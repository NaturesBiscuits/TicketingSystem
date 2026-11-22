// The group seating race. A crowd of lab bots, each booking for a party of 1
// to 4, asks for overlapping seats AT ONCE through the real reserve_seats
// (each its own HTTP call and transaction). The database holds every group
// whole or not at all. Then, per round:
//   1. read who holds what, from the database (lab_snapshot);
//   2. give every refused fan the seat planner's options (the same code as
//      the booking pop-up) on that seat map; each takes the best match;
//   3. race those fans again, all at once.
// Up to three rounds. Two refused fans can be offered the same free seats, so
// later rounds collide too, and the database settles those the same way.
// Finally the database audits the sandbox (no seat in two holds, no half-held
// group) and records the run.
//
// Same safety as /api/lab/run: sandbox only, one run at a time, a per-visitor
// and site-wide budget, and the secret key never leaves this server. The
// browser only sends how many fans to simulate.
import type { NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { LabSnapshot, LabVerification } from "@/features/lab/lab";
import {
  MAX_ROUNDS,
  clampFans,
  holdersFrom,
  offerFor,
  pickFans,
  sandboxLayout,
  summarizeGroups,
  type GroupAttempt,
  type GroupRound,
} from "@/features/lab/groups";
import { adminOr503, beginRun, json, timed, withTraces } from "../shared";

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const input = (await request.json().catch(() => null)) as {
    fans?: unknown;
  } | null;
  const fanCount = clampFans(input?.fans);

  const configured = adminOr503(getSupabaseAdminClient);
  if ("response" in configured) return configured.response;
  const { admin } = configured;
  const begun = await beginRun(admin, request, "groups", fanCount);
  if ("response" in begun) return begun.response;
  const { runId, seats, quota } = begun;

  const started = performance.now();
  const fans = pickFans(seats, fanCount);
  const rounds: GroupRound[] = [];
  try {
    let racing = fans.map((f) => ({ fan: f.fan, seatIds: f.wanted }));
    for (let round = 1; round <= MAX_ROUNDS && racing.length; round++) {
      const pending = await Promise.all(
        racing.map((r) =>
          timed(
            `fan ${r.fan}`,
            () =>
              admin.rpc("lab_reserve_traced", {
                p_run: runId,
                p_bot: r.fan,
                p_seat_ids: r.seatIds,
              }),
            () => ({ won: true, outcome: "HELD" }),
          ),
        ),
      );
      const attempts: GroupAttempt[] = withTraces(pending).map((a, i) => ({
        fan: racing[i].fan,
        seatIds: racing[i].seatIds,
        won: a.won,
        outcome: a.outcome,
        message: a.message,
        ms: Math.round(a.ms),
        trace: a.trace,
      }));
      // Who holds what now, as the database stores it.
      const snapshot = await admin.rpc("lab_snapshot", { p_run: runId });
      if (snapshot.error) throw new Error(snapshot.error.message);
      const holders = holdersFrom(seats, snapshot.data as LabSnapshot);
      const layout = sandboxLayout(seats, holders);
      // Only seat refusals get options; anything else ends that fan's night.
      const offers = attempts
        .filter((a) => !a.won && a.outcome === "SEAT_UNAVAILABLE")
        .map((a) => offerFor(layout, a.fan, a.seatIds));
      rounds.push({ round, attempts, holders, offers });
      racing = offers.flatMap((o) => {
        const pick = o.choices.find((c) => c.key === o.picked);
        return pick ? [{ fan: o.fan, seatIds: pick.seatIds }] : [];
      });
    }
  } catch (error) {
    // Release the lease even when the run could not complete.
    await admin.rpc("lab_finish", {
      p_run: runId,
      p_summary: {
        attempts: rounds.reduce((n, r) => n + r.attempts.length, 0),
        error: true,
      },
    });
    return json(500, {
      code: "INVALID_REQUEST",
      message:
        error instanceof Error ? error.message : "The lab run did not finish.",
    });
  }

  const summary = summarizeGroups(fans, rounds, performance.now() - started);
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
    fans,
    seats,
    rounds,
    summary,
    quota,
    verification: finish.data as LabVerification,
  });
}
