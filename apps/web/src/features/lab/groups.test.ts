import { describe, expect, it } from "vitest";
import type { LabSeat } from "./lab";
import {
  choicesOn,
  clampFans,
  holdersFrom,
  offerFor,
  pickFans,
  sandboxLayout,
  summarizeGroups,
  type GroupRound,
} from "./groups";

// The sandbox: rows A-E, 10 seats each.
const seats: LabSeat[] = ["A", "B", "C", "D", "E"].flatMap((row) =>
  Array.from({ length: 10 }, (_, i) => ({
    seatId: `s-${row}-${i + 1}`,
    row,
    number: String(i + 1),
  })),
);
const id = (label: string) => `s-${label[0]}-${label.slice(1)}`;
/** A repeatable random sequence (mulberry32). */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("the crowd", () => {
  it("gives every fan a party of 1 to 4 seats side by side in one row", () => {
    const fans = pickFans(seats, 24, seeded(7));
    expect(fans).toHaveLength(24);
    expect(fans.map((f) => f.fan)).toEqual(
      Array.from({ length: 24 }, (_, i) => i + 1),
    );
    for (const f of fans) {
      expect(f.size).toBeGreaterThanOrEqual(1);
      expect(f.size).toBeLessThanOrEqual(4);
      expect(f.wanted).toHaveLength(f.size);
      const row = f.wanted[0].split("-")[1];
      const numbers = f.wanted.map((s) => Number(s.split("-")[2]));
      expect(f.wanted.every((s) => s.split("-")[1] === row)).toBe(true);
      expect(numbers).toEqual(numbers.map((_, i) => numbers[0] + i));
    }
  });
  it("crowds the front rows, so groups collide", () => {
    const fans = pickFans(seats, 600, seeded(3));
    const inRow = (row: string) =>
      fans.filter((f) => f.wanted[0].startsWith(`s-${row}-`)).length;
    expect(inRow("A")).toBeGreaterThan(inRow("C"));
    expect(inRow("C")).toBeGreaterThan(inRow("E"));
  });
  it("keeps the fan count within the lab's limits", () => {
    expect(clampFans(2)).toBe(6);
    expect(clampFans(99)).toBe(24);
    expect(clampFans("nope")).toBe(16);
  });
});

describe("reading the database's answer", () => {
  it("maps lab_snapshot rows to the fan holding each seat", () => {
    expect(
      holdersFrom(seats, {
        seats: [
          { seat: "A4", status: "HELD", holder: "bot 3" },
          { seat: "B1", status: "HELD", holder: "bot 12" },
          { seat: "C9", status: "SOLD", holder: null },
        ],
      }),
    ).toEqual({ [id("A4")]: 3, [id("B1")]: 12 });
  });
});

describe("what a refused fan is offered", () => {
  it("a pair that lost A6 to a party of three keeps A7 and adds A8", () => {
    const layout = sandboxLayout(seats, {
      [id("A4")]: 1,
      [id("A5")]: 1,
      [id("A6")]: 1,
    });
    const offer = offerFor(layout, 2, ids("A6", "A7"));
    expect(offer.lostIds).toEqual([id("A6")]);
    expect(offer.keptIds).toEqual([id("A7")]);
    const keep = offer.choices[0];
    expect(keep).toMatchObject({
      id: "keep",
      kind: "ROW",
      recommended: true,
      seatIds: ids("A7", "A8"),
      seatsText: "Lab floor · Row A · Seats 7–8",
    });
    expect(offer.picked).toBe(keep.key);
    expect(offer.choices.at(-1)).toMatchObject({
      id: "fewer",
      title: "Buy only the seat still available",
    });
    // The page rebuilds the same options with seats it can draw.
    expect(choicesOn(layout, offer)[0].plan.seats.map((s) => s.seatId)).toEqual(
      ids("A7", "A8"),
    );
  });
  it("a single fan who lost their seat is offered the closest free ones", () => {
    const layout = sandboxLayout(seats, { [id("B5")]: 4 });
    const offer = offerFor(layout, 9, ids("B5"));
    expect(offer.choices.map((c) => c.seatIds[0])).toEqual(
      ids("B4", "B6", "A5"),
    );
    expect(offer.choices[2].title).toBe("1 row closer to the stage");
  });
});

function ids(...labels: string[]) {
  return labels.map(id);
}

describe("how the crowd ended up", () => {
  it("counts who sat side by side, close by, or not at all", () => {
    const fans = [
      { fan: 1, size: 3, wanted: ids("A4", "A5", "A6") },
      { fan: 2, size: 2, wanted: ids("A6", "A7") },
      { fan: 3, size: 4, wanted: ids("A3", "A4", "A5", "A6") },
    ];
    const rounds: GroupRound[] = [
      {
        round: 1,
        holders: {},
        attempts: [
          {
            fan: 1,
            seatIds: fans[0].wanted,
            won: true,
            outcome: "HELD",
            ms: 40,
          },
          {
            fan: 2,
            seatIds: fans[1].wanted,
            won: false,
            outcome: "SEAT_UNAVAILABLE",
            ms: 50,
          },
          {
            fan: 3,
            seatIds: fans[2].wanted,
            won: false,
            outcome: "SEAT_UNAVAILABLE",
            ms: 60,
          },
        ],
        offers: [
          {
            fan: 2,
            lostIds: ids("A6"),
            keptIds: ids("A7"),
            picked: "keep",
            choices: [
              {
                key: "keep",
                id: "keep",
                title: "",
                seatsText: "",
                note: "",
                recommended: true,
                kind: "ROW",
                seatIds: ids("A7", "A8"),
              },
            ],
          },
          {
            fan: 3,
            lostIds: ids("A4", "A5", "A6"),
            keptIds: ids("A3"),
            picked: "keep",
            choices: [
              {
                key: "keep",
                id: "keep",
                title: "",
                seatsText: "",
                note: "",
                recommended: true,
                kind: "STACKED",
                seatIds: ids("A2", "A3", "B2", "B3"),
              },
            ],
          },
        ],
      },
      {
        round: 2,
        holders: {},
        attempts: [
          {
            fan: 2,
            seatIds: ids("A7", "A8"),
            won: true,
            outcome: "HELD",
            ms: 30,
          },
          {
            fan: 3,
            seatIds: ids("A2", "A3", "B2", "B3"),
            won: true,
            outcome: "HELD",
            ms: 35,
          },
        ],
        offers: [],
      },
    ];
    expect(summarizeGroups(fans, rounds, 900)).toMatchObject({
      fans: 3,
      seated: 3,
      sideBySide: 2,
      closeBy: 1,
      fewer: 0,
      unseated: 0,
      rounds: 2,
      attempts: 5,
      winners: 3,
      elapsedMs: 900,
    });
  });
});
