import { describe, expect, it } from "vitest";
import {
  clampBots,
  isScenario,
  seatRequests,
  summarize,
  type LabSeat,
} from "./lab";

const seats: LabSeat[] = ["A", "B", "C", "D", "E"].flatMap((row) =>
  Array.from({ length: 10 }, (_, i) => ({
    seatId: `${row}${i + 1}`,
    row,
    number: String(i + 1),
  })),
);

describe("concurrency lab", () => {
  it("sends every bot at seat A1 in the same-seat race", () => {
    const wanted = seatRequests("same-seat", seats, 5);
    expect(wanted).toHaveLength(5);
    expect(new Set(wanted.flat())).toEqual(new Set(["A1"]));
  });
  it("gives each overlap bot 3 side-by-side seats in rows A-B", () => {
    let n = 0;
    const random = () => [0.1, 0.95, 0.7, 0.0][n++ % 4];
    for (const ids of seatRequests("overlap", seats, 40, random)) {
      expect(ids).toHaveLength(3);
      const row = ids[0][0];
      expect(["A", "B"]).toContain(row);
      const numbers = ids.map((id) => Number(id.slice(1)));
      expect(ids.every((id) => id[0] === row)).toBe(true);
      expect(numbers[1] - numbers[0]).toBe(1);
      expect(numbers[2] - numbers[1]).toBe(1);
      expect(numbers[2]).toBeLessThanOrEqual(10);
    }
  });
  it("uses one fixed hold for the webhook and door races", () => {
    expect(seatRequests("webhooks", seats, 10)).toEqual([["C1", "C2"]]);
    expect(seatRequests("door", seats, 10)).toEqual([["D1"]]);
  });
  it("summarizes outcomes and latency", () => {
    const summary = summarize(
      [
        { actor: "1", won: true, outcome: "HELD", ms: 10 },
        { actor: "2", won: false, outcome: "SEAT_UNAVAILABLE", ms: 30 },
        { actor: "3", won: false, outcome: "SEAT_UNAVAILABLE", ms: 20 },
      ],
      1,
      42.4,
    );
    expect(summary).toMatchObject({
      attempts: 3,
      winners: 1,
      rejected: 2,
      outcomes: { HELD: 1, SEAT_UNAVAILABLE: 2 },
      p50Ms: 20,
      maxMs: 30,
      elapsedMs: 42,
    });
  });
  it("validates what the browser may ask for", () => {
    expect(isScenario("door")).toBe(true);
    expect(isScenario("drop table")).toBe(false);
    expect(clampBots(500)).toBe(100);
    expect(clampBots(1)).toBe(2);
    expect(clampBots("nope")).toBe(100);
  });
});
