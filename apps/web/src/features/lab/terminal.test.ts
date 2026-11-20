import { describe, expect, it } from "vitest";
import type { LabAttempt, LabRunResult } from "./lab";
import { psqlTable, transcript } from "./terminal";

const attempt = (
  n: number,
  won: boolean,
  at: number,
  pid: number,
): LabAttempt => ({
  actor: `bot ${n}`,
  won,
  outcome: won ? "HELD" : "SEAT_UNAVAILABLE",
  detail: "A1",
  message: won ? undefined : "One or more seats were just taken.",
  ms: 40,
  trace: { pid, xid: String(9000 + n), at, dbMs: 0.5 },
});

const run: LabRunResult = {
  runId: "3f2a91c0-0000-4000-8000-000000000000",
  scenario: "same-seat",
  bots: 3,
  seatCount: 50,
  attempts: [
    attempt(1, false, 2.5, 101),
    attempt(2, true, 0.75, 102),
    attempt(3, false, 1.5, 101),
  ],
  summary: {
    attempts: 3,
    winners: 1,
    rejected: 2,
    outcomes: { HELD: 1, SEAT_UNAVAILABLE: 2 },
    p50Ms: 40,
    p95Ms: 40,
    maxMs: 40,
    elapsedMs: 45,
  },
  verification: {
    heldSeats: 1,
    soldSeats: 0,
    activeHolds: 1,
    orders: 0,
    tickets: 0,
    successfulPayments: 0,
    admissions: 0,
    seatsInTwoHolds: 0,
    partialHolds: 0,
    duplicateTickets: 0,
    extraOrders: 0,
    doubleAdmissions: 0,
    violations: 0,
    expectedOutcome: true,
    passed: true,
  },
  snapshot: {
    seats: [{ seat: "A1", status: "HELD", holder: "bot 2" }],
    orders: [],
    scans: [],
  },
};

describe("database terminal", () => {
  it("lays out tables like psql", () => {
    const t = psqlTable(["seat", "n"], [["A1", "7"]], [1]);
    expect(t.head).toEqual([" seat | n", "------+---"]);
    expect(t.body).toEqual([" A1   | 7"]);
    expect(t.foot).toBe("(1 row)");
  });

  it("lists requests in the order Postgres finished them", () => {
    const lines = transcript(run);
    const rows = lines.filter((l) => l.text.includes(" · A1"));
    expect(rows.map((l) => l.text.match(/bot \d/)![0])).toEqual([
      "bot 2",
      "bot 3",
      "bot 1",
    ]);
    expect(rows.map((l) => l.kind)).toEqual(["ok", "err", "err"]);
    expect(rows[0].text).toContain("HELD · A1");
  });

  it("prints each database error once, with how many raised it", () => {
    const text = transcript(run).map((l) => l.text);
    expect(
      text.filter((t) => t === "ERROR:  One or more seats were just taken."),
    ).toHaveLength(1);
    expect(text).toContain("HINT:  SEAT_UNAVAILABLE");
    expect(text.some((t) => t.includes("raised in 2 transactions"))).toBe(true);
  });

  it("counts backends and transactions from the trace", () => {
    const text = transcript(run).map((l) => l.text);
    expect(text).toContain("-- 3 requests on 2 backend connections,");
    expect(text).toContain(
      "-- 3 separate transactions, all done within 2.50 ms.",
    );
  });

  it("shows the snapshot rows and the audit verdict", () => {
    const lines = transcript(run);
    const text = lines.map((l) => l.text);
    expect(text).toContain(" A1   | HELD   | bot 2");
    expect(text).toContain(" seats_in_two_holds |     0");
    expect(lines.at(-1)).toEqual({
      kind: "ok",
      text: "PASSED · 0 violations · recorded on the scoreboard",
    });
  });
});
