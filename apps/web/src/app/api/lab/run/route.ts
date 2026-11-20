// The Concurrency Lab runner. Fires N requests at the database AT ONCE, each a
// separate HTTP call and a separate database transaction acting as a different
// lab bot, through the real booking functions. Then asks the database to audit
// itself and returns both views.
//
// Each racing request goes through a lab_*_traced wrapper, so the response
// also carries what Postgres saw for it (backend pid, transaction id, its own
// clock, the error it raised). The read-only database terminal on /lab shows
// that.
//
// Safety
// * The bots can only touch the sandbox event (enforced in SQL, not here).
// * One run at a time plus a cool-down, enforced by a lease row in SQL; a
//   second visitor gets 429 instead of interleaving with a running race.
// * A budget per visitor (3 runs per 10 minutes) and site-wide (60 per hour),
//   also in SQL, so the free-tier database can't be kept busy all day. The
//   visitor is an HMAC of their IP address; the address is never stored.
// * The secret key never leaves this server; the browser only sends a
//   scenario name and a bot count, both validated.
import { createHmac } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  clampBots,
  isScenario,
  seatNames,
  seatRequests,
  summarize,
  type LabAttempt,
  type LabQuota,
  type LabSeat,
  type LabSnapshot,
  type LabVerification,
} from "@/features/lab/lab";

export const maxDuration = 30;
const json = (
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
) =>
  NextResponse.json(body, {
    status,
    headers: { "cache-control": "no-store", ...headers },
  });

/**
 * Who is asking, without keeping their address: an HMAC of the client IP,
 * keyed with the server's secret. On Vercel the platform sets
 * x-forwarded-for itself, so a client can't pick its own.
 */
function visitorId(request: NextRequest, secret: string) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  return createHmac("sha256", secret).update(`lab-visitor:${ip}`).digest("hex");
}

interface RpcResult {
  data: unknown;
  error: { message: string; hint?: string | null } | null;
}
/** What a lab_*_traced function returns: the outcome plus Postgres's view. */
interface Traced {
  ok: boolean;
  pid: number;
  xid: string | null;
  startedMs: number;
  finishedMs: number;
  code: string | null;
  message: string | null;
  reservationId?: string | null;
  result?: Record<string, unknown> | null;
}
type Judged = Omit<LabAttempt, "actor" | "ms" | "trace">;
type Pending = Omit<LabAttempt, "trace"> & { raw?: Traced };

async function timed(
  actor: string,
  call: () => PromiseLike<RpcResult>,
  judge: (t: Traced) => Judged,
): Promise<Pending> {
  const started = performance.now();
  const r = await call();
  const ms = performance.now() - started;
  // r.error means the call never ran (network, permissions). A refusal by the
  // booking rules comes back as data with ok = false.
  if (r.error || !r.data)
    return {
      actor,
      won: false,
      outcome: r.error?.hint || "ERROR",
      message: r.error?.message,
      ms,
    };
  const t = r.data as Traced;
  const judged: Judged = t.ok
    ? judge(t)
    : {
        won: false,
        outcome: t.code || "ERROR",
        message: t.message ?? undefined,
      };
  return { actor, ...judged, raw: t, ms };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
/** Database clock times, relative to the first request that reached it. */
function withTraces(pending: Pending[]): LabAttempt[] {
  const starts = pending.flatMap((p) => (p.raw ? [p.raw.startedMs] : []));
  const t0 = starts.length ? Math.min(...starts) : 0;
  return pending.map(({ raw, ...a }) => ({
    ...a,
    trace: raw
      ? {
          pid: raw.pid,
          xid: raw.xid,
          at: round2(raw.finishedMs - t0),
          dbMs: round2(raw.finishedMs - raw.startedMs),
        }
      : undefined,
  }));
}

export async function POST(request: NextRequest) {
  const input = (await request.json().catch(() => null)) as {
    scenario?: unknown;
    bots?: unknown;
  } | null;
  if (!isScenario(input?.scenario))
    return json(400, {
      code: "INVALID_REQUEST",
      message: "Choose a scenario.",
    });
  const scenario = input.scenario;
  const bots = clampBots(input.bots);

  let admin;
  try {
    admin = getSupabaseAdminClient();
  } catch (error) {
    return json(503, {
      code: "INVALID_REQUEST",
      message:
        error instanceof Error ? error.message : "The lab is not configured.",
    });
  }

  const begin = await admin.rpc("lab_begin_visitor", {
    p_visitor: visitorId(request, process.env.SUPABASE_SECRET_KEY!),
    p_scenario: scenario,
    p_bots: bots,
  });
  if (begin.error) {
    const { hint, message, details } = begin.error;
    // LAB_LIMIT carries the seconds until the visitor's next run.
    const retryAfter =
      hint === "LAB_LIMIT" ? Math.max(1, Number(details) || 60) : undefined;
    return json(
      hint === "LAB_BUSY" || hint === "LAB_LIMIT" ? 429 : 400,
      { code: hint || "INVALID_REQUEST", message, retryAfter },
      retryAfter ? { "retry-after": String(retryAfter) } : {},
    );
  }
  const { runId, seats, quota } = begin.data as {
    runId: string;
    seats: LabSeat[];
    quota: LabQuota;
  };

  const started = performance.now();
  let pending: Pending[] = [];
  let winners = 0;
  try {
    const wanted = seatRequests(scenario, seats, bots);
    if (scenario === "same-seat" || scenario === "overlap") {
      pending = await Promise.all(
        wanted.map((ids, i) =>
          timed(
            `bot ${i + 1}`,
            () =>
              admin.rpc("lab_reserve_traced", {
                p_run: runId,
                p_bot: i + 1,
                p_seat_ids: ids,
              }),
            () => ({ won: true, outcome: "HELD" }),
          ).then((a) => ({ ...a, detail: seatNames(seats, ids) })),
        ),
      );
      winners = pending.filter((a) => a.won).length;
    } else {
      // One bot holds and pays. Then the race: N webhook deliveries for that
      // payment, or N door scans of the resulting ticket, all at once.
      const hold = await admin.rpc("lab_reserve", {
        p_run: runId,
        p_bot: 1,
        p_seat_ids: wanted[0],
      });
      if (hold.error) throw new Error(hold.error.message);
      const payment = await admin.rpc("lab_start_payment", {
        p_run: runId,
        p_bot: 1,
        p_reservation_id: hold.data,
      });
      if (payment.error) throw new Error(payment.error.message);
      const paymentId = (payment.data as { paymentId: string }).paymentId;
      if (scenario === "webhooks") {
        pending = await Promise.all(
          Array.from({ length: bots }, (_, i) =>
            timed(
              `webhook ${i + 1}`,
              () =>
                admin.rpc("lab_webhook_traced", {
                  p_run: runId,
                  p_payment_id: paymentId,
                  p_delivery: i + 1,
                }),
              (t) => {
                const state = t.result as {
                  status: string;
                  orderId: string | null;
                };
                return {
                  won: state.status === "SUCCEEDED" && !!state.orderId,
                  outcome: state.orderId ? "SAME_ORDER" : state.status,
                  detail: state.orderId
                    ? `Order ${state.orderId.slice(0, 8)}`
                    : undefined,
                };
              },
            ),
          ),
        );
        const orders = new Set(
          pending.map((a) => a.detail).filter((d): d is string => !!d),
        );
        winners = orders.size;
      } else {
        const paid = await admin.rpc("complete_payment", {
          p_payment_id: paymentId,
          p_outcome: "APPROVED",
          p_provider_ref: "sim_lab_0",
          p_card_last4: "4242",
        });
        const orderId = (paid.data as { orderId: string | null } | null)
          ?.orderId;
        if (paid.error || !orderId)
          throw new Error(paid.error?.message ?? "The payment did not settle.");
        const ticket = await admin
          .from("tickets")
          .select("id")
          .eq("order_id", orderId)
          .single();
        if (ticket.error) throw new Error(ticket.error.message);
        pending = await Promise.all(
          Array.from({ length: bots }, (_, i) => {
            const gate = i % 2 ? "Gate B" : "Gate A";
            return timed(
              `scanner ${i + 1} · ${gate}`,
              () =>
                admin.rpc("lab_scan_traced", {
                  p_run: runId,
                  p_ticket_id: ticket.data.id,
                  p_gate: gate,
                }),
              (t) => {
                const scan = t.result as {
                  result: string;
                  usedGate: string | null;
                };
                return {
                  won: scan.result === "ADMITTED",
                  outcome: scan.result,
                  detail:
                    scan.result === "ALREADY_USED"
                      ? `Already let in at ${scan.usedGate}`
                      : undefined,
                };
              },
            );
          }),
        );
        winners = pending.filter((a) => a.won).length;
      }
    }
  } catch (error) {
    // Release the lease even when the run could not complete.
    await admin.rpc("lab_finish", {
      p_run: runId,
      p_summary: { attempts: pending.length, error: true },
    });
    return json(500, {
      code: "INVALID_REQUEST",
      message:
        error instanceof Error ? error.message : "The lab run did not finish.",
    });
  }

  const attempts = withTraces(pending);
  const summary = summarize(attempts, winners, performance.now() - started);
  // The rows as the database stores them, read while the run still holds the
  // lease. Display only: if this read fails, the run still counts.
  const snapshot = await admin.rpc("lab_snapshot", { p_run: runId });
  const finish = await admin.rpc("lab_finish", {
    p_run: runId,
    p_summary: summary,
  });
  if (finish.error)
    return json(500, {
      code: "INVALID_REQUEST",
      message: finish.error.message,
    });
  return json(200, {
    runId,
    scenario,
    bots,
    seatCount: seats.length,
    quota,
    attempts: attempts.map((a) => ({ ...a, ms: Math.round(a.ms) })),
    summary,
    verification: finish.data as LabVerification,
    snapshot: snapshot.error ? undefined : (snapshot.data as LabSnapshot),
  });
}
