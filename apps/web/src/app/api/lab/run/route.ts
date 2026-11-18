// The Concurrency Lab runner. Fires N requests at the database AT ONCE, each a
// separate HTTP call and a separate database transaction acting as a different
// lab bot, through the real booking functions. Then asks the database to audit
// itself and returns both views.
//
// Safety
// * The bots can only touch the sandbox event (enforced in SQL, not here).
// * One run at a time plus a cool-down, enforced by a lease row in SQL; a
//   second visitor gets 429 instead of interleaving with a running race.
// * The secret key never leaves this server; the browser only sends a
//   scenario name and a bot count, both validated.
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  clampBots,
  isScenario,
  seatNames,
  seatRequests,
  summarize,
  type LabAttempt,
  type LabSeat,
  type LabVerification,
} from "@/features/lab/lab";

export const maxDuration = 30;
const json = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

interface RpcResult {
  data: unknown;
  error: { message: string; hint?: string | null } | null;
}
async function timed(
  actor: string,
  call: () => PromiseLike<RpcResult>,
  judge: (r: RpcResult) => Omit<LabAttempt, "actor" | "ms">,
): Promise<LabAttempt> {
  const started = performance.now();
  const result = await call();
  return { actor, ...judge(result), ms: performance.now() - started };
}
const refused = (r: RpcResult) => ({
  won: false,
  outcome: r.error?.hint || "ERROR",
  detail: r.error?.message,
});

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

  const begin = await admin.rpc("lab_begin", {
    p_scenario: scenario,
    p_bots: bots,
  });
  if (begin.error)
    return json(begin.error.hint === "LAB_BUSY" ? 429 : 400, {
      code: begin.error.hint || "INVALID_REQUEST",
      message: begin.error.message,
    });
  const { runId, seats } = begin.data as { runId: string; seats: LabSeat[] };

  const started = performance.now();
  let attempts: LabAttempt[] = [];
  let winners = 0;
  try {
    const wanted = seatRequests(scenario, seats, bots);
    if (scenario === "same-seat" || scenario === "overlap") {
      attempts = await Promise.all(
        wanted.map((ids, i) =>
          timed(
            `Bot ${i + 1}`,
            () =>
              admin.rpc("lab_reserve", {
                p_run: runId,
                p_bot: i + 1,
                p_seat_ids: ids,
              }),
            (r) =>
              r.error
                ? { ...refused(r), detail: seatNames(seats, ids) }
                : {
                    won: true,
                    outcome: "HELD",
                    detail: seatNames(seats, ids),
                  },
          ),
        ),
      );
      winners = attempts.filter((a) => a.won).length;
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
      const webhook = (i: number) =>
        admin.rpc("complete_payment", {
          p_payment_id: paymentId,
          p_outcome: "APPROVED",
          p_provider_ref: `sim_lab_${i}`,
          p_card_last4: "4242",
        });
      if (scenario === "webhooks") {
        attempts = await Promise.all(
          Array.from({ length: bots }, (_, i) =>
            timed(
              `Webhook ${i + 1}`,
              () => webhook(i + 1),
              (r) => {
                if (r.error) return refused(r);
                const state = r.data as {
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
          attempts.map((a) => a.detail).filter((d): d is string => !!d),
        );
        winners = orders.size;
      } else {
        const paid = await webhook(0);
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
        attempts = await Promise.all(
          Array.from({ length: bots }, (_, i) => {
            const gate = i % 2 ? "Gate B" : "Gate A";
            return timed(
              `Scanner ${i + 1} · ${gate}`,
              () =>
                admin.rpc("lab_scan", {
                  p_run: runId,
                  p_ticket_id: ticket.data.id,
                  p_gate: gate,
                }),
              (r) => {
                if (r.error) return refused(r);
                const scan = r.data as {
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
        winners = attempts.filter((a) => a.won).length;
      }
    }
  } catch (error) {
    // Release the lease even when the run could not complete.
    await admin.rpc("lab_finish", {
      p_run: runId,
      p_summary: { attempts: attempts.length, error: true },
    });
    return json(500, {
      code: "INVALID_REQUEST",
      message:
        error instanceof Error ? error.message : "The lab run did not finish.",
    });
  }

  const summary = summarize(attempts, winners, performance.now() - started);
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
    attempts: attempts.map((a) => ({ ...a, ms: Math.round(a.ms) })),
    summary,
    verification: finish.data as LabVerification,
  });
}
