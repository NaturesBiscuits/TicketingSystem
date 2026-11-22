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
import type { NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  clampBots,
  isScenario,
  seatNames,
  seatRequests,
  summarize,
  type LabSnapshot,
  type LabVerification,
} from "@/features/lab/lab";
import {
  adminOr503,
  beginRun,
  json,
  timed,
  withTraces,
  type Pending,
} from "../shared";

export const maxDuration = 30;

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

  const configured = adminOr503(getSupabaseAdminClient);
  if ("response" in configured) return configured.response;
  const { admin } = configured;
  const begun = await beginRun(admin, request, scenario, bots);
  if ("response" in begun) return begun.response;
  const { runId, seats, quota } = begun;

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
