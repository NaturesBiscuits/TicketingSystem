import { describe, expect, it } from "vitest";
import type { EventSeat, Venue } from "@/types/domain";
import { previewSeats } from "./preview";
import {
  buildLayout,
  describePlan,
  findGroupPlans,
  planRegroup,
  seatRanges,
} from "./group-seating";

// Floor: rows A–D, 10 seats. Balcony: rows E–F, 12 seats, cheaper.
const venue: Venue = {
  id: "v",
  name: "Test venue",
  city: "Manila",
  address: "Test",
  description: "",
  sections: [
    {
      id: "floor",
      name: "Floor",
      rows: ["A", "B", "C", "D"],
      seatsPerRow: 10,
      defaultPrice: 2000,
    },
    {
      id: "balcony",
      name: "Balcony",
      rows: ["E", "F"],
      seatsPerRow: 12,
      defaultPrice: 1000,
    },
  ],
};
const section = (row: string) => (row < "E" ? "floor" : "balcony");
/** "A3" -> the seat id previewSeats gives row A, seat 3. */
const id = (label: string) =>
  `v-${section(label[0])}-${label[0]}-${label.slice(1)}`;
const ids = (...labels: string[]) => labels.map(id);
const short = (s: EventSeat) => `${s.seat.row}${s.seat.number}`;

function map(taken: string[] = [], free?: string[]) {
  const seats = previewSeats(venue);
  for (const s of seats) {
    const label = short(s);
    if (free ? !free.includes(label) : taken.includes(label)) s.status = "SOLD";
  }
  return { seats, layout: buildLayout(venue, seats) };
}
const labels = (plan?: { seats: EventSeat[] }) => plan?.seats.map(short);

describe("seat layout", () => {
  it("orders rows from the stage back, with a walkway between sections", () => {
    const { layout } = map();
    expect(layout.rows.map((r) => `${r.label}@${r.y}`)).toEqual([
      "A@0",
      "B@1",
      "C@2",
      "D@3",
      "E@5",
      "F@6",
    ]);
  });
  it("centres every row, the way the map draws it", () => {
    const { layout } = map();
    expect(layout.cells.get(id("A1"))!.x).toBe(-4.5);
    expect(layout.cells.get(id("E1"))!.x).toBe(-5.5);
    expect(layout.cells.get(id("A6"))!.x).toBe(0.5);
  });
});

describe("finding seats for a group", () => {
  it("picks seats side by side, front and centre, when nobody says where", () => {
    const [plan] = findGroupPlans(map().layout, { size: 4 });
    expect(plan.kind).toBe("ROW");
    expect(labels(plan)).toEqual(["A4", "A5", "A6", "A7"]);
  });
  it("puts 8 people one row behind the other when no row has 8 free", () => {
    // Seat 5 is gone in every floor row, so the longest run is 5 seats.
    const { layout } = map(["A5", "B5", "C5", "D5"]);
    const [plan] = findGroupPlans(layout, { size: 8, sectionId: "floor" });
    expect(plan.kind).toBe("STACKED");
    expect(plan.rows).toBe(2);
    expect(labels(plan)).toEqual([
      "A6",
      "A7",
      "A8",
      "A9",
      "B6",
      "B7",
      "B8",
      "B9",
    ]);
    expect(describePlan(plan)).toBe("8 seats, one row behind the other");
  });
  it("prefers a whole row elsewhere over splitting, when one exists", () => {
    const { layout } = map(["A5", "B5", "C5", "D5"]);
    const [plan] = findGroupPlans(layout, { size: 8 });
    expect(plan.kind).toBe("ROW");
    expect(plan.seats.every((s) => s.seat.row === "E")).toBe(true);
  });
  it("keeps a scattered group as tight as the free seats allow", () => {
    // A checkerboard: no two free seats touch, side by side or front to back.
    const free = ["A", "B", "C", "D"].flatMap((row, r) =>
      Array.from({ length: 5 }, (_, i) => `${row}${i * 2 + 1 + (r % 2)}`),
    );
    const { layout } = map([], free);
    const [plan] = findGroupPlans(layout, { size: 3, sectionId: "floor" });
    expect(plan.kind).toBe("NEARBY");
    const rows = new Set(plan.seats.map((s) => s.seat.row));
    expect(rows.size).toBeLessThanOrEqual(2);
    expect(describePlan(plan)).toBe("3 seats, as close together as possible");
  });
  it("stays near the seats the fan picked", () => {
    const [plan] = findGroupPlans(map().layout, {
      size: 2,
      near: ids("E11", "E12"),
    });
    expect(labels(plan)).toEqual(["E11", "E12"]);
  });
  it("always keeps the seats the fan still has", () => {
    const { layout } = map(["A4"]);
    const [plan] = findGroupPlans(layout, {
      size: 3,
      include: ids("A3"),
      near: ids("A3", "A4"),
    });
    // A2–A3 next to it plus one more: A1–A3 is the only unbroken run.
    expect(labels(plan)).toEqual(["A1", "A2", "A3"]);
  });
  it("steers away from seats other fans are eyeing", () => {
    const [plan] = findGroupPlans(map().layout, {
      size: 2,
      contested: { [id("A5")]: 1, [id("A6")]: 2 },
    });
    expect(labels(plan)).not.toContain("A5");
    expect(labels(plan)).not.toContain("A6");
  });
  it("uses every seat left when fewer are free than the group needs", () => {
    const { layout } = map([], ["C2", "C3", "F7"]);
    const [plan] = findGroupPlans(layout, { size: 5 });
    expect(plan.seats).toHaveLength(3);
  });
  it("offers other options that share no seat, for “try another”", () => {
    const plans = findGroupPlans(map().layout, {
      size: 4,
      limit: 4,
      distinct: true,
    });
    expect(plans).toHaveLength(4);
    const all = plans.flatMap((p) => p.seats.map((s) => s.seatId));
    expect(new Set(all).size).toBe(all.length);
  });
  it("reads seats the way people say them", () => {
    const { seats } = map();
    const pick = seats.filter((s) =>
      ["C3", "C4", "C5", "C6", "D4"].includes(short(s)),
    );
    expect(seatRanges(pick)).toBe("Row C · Seats 3–6; Row D · Seat 4");
    expect(seatRanges(pick.slice(3), { sections: true })).toBe(
      "Floor · Row C · Seat 6; Row D · Seat 4",
    );
  });
});

describe("regrouping after a seat is taken", () => {
  it("fan 2 had A1 and A3, fan 1 took A1 and A2: keep A3 and sit together", () => {
    const { layout } = map(["A1", "A2"]);
    const regroup = planRegroup(layout, {
      lostIds: ids("A1"),
      keptIds: ids("A3"),
    });
    expect(regroup.wanted).toBe(2);
    const [keep, ...rest] = regroup.choices;
    expect(keep).toMatchObject({
      id: "keep",
      title: "Keep your seat and sit together",
      seatsText: "Floor · Row A · Seats 3–4",
      note: "Adds Row A · Seat 4. Same price as your original seats.",
      recommended: true,
    });
    // Moving elsewhere would give the same pair, so it isn't offered twice.
    expect(rest.map((c) => c.id)).toEqual(["fewer"]);
    expect(rest[0]).toMatchObject({
      title: "Buy only the seat still available",
      note: "1 person in your group would need to book separately.",
    });
  });
  it("offers the whole group together elsewhere when the kept seats are boxed in", () => {
    // Fan wanted A2–A5; A2 and A3 were taken; A1 and A6 are sold too.
    const { layout } = map(["A1", "A2", "A3", "A6"]);
    const regroup = planRegroup(layout, {
      lostIds: ids("A2", "A3"),
      keptIds: ids("A4", "A5"),
    });
    const keep = regroup.choices.find((c) => c.id === "keep")!;
    expect(keep.plan.kind).not.toBe("ROW");
    const together = regroup.choices.find((c) => c.id === "together")!;
    expect(together.plan.kind).toBe("ROW");
    expect(together.title).toBe("Move everyone side by side");
    expect(together.recommended).toBe(true);
    // Right behind where they wanted to sit, at the same price.
    expect(together.seatsText).toBe("Floor · Row B · Seats 2–5");
    expect(together.note).toMatch(/Same price/);
  });
  it("says what a move costs when it changes the price", () => {
    // The whole floor is gone except A1 (still the fan's): balcony it is.
    const floorFree = ["A1"];
    const balcony = ["E", "F"].flatMap((row) =>
      Array.from({ length: 12 }, (_, i) => `${row}${i + 1}`),
    );
    const { layout } = map([], [...floorFree, ...balcony]);
    const regroup = planRegroup(layout, {
      lostIds: ids("A2"),
      keptIds: ids("A1"),
    });
    const together = regroup.choices.find((c) => c.id === "together")!;
    expect(together.seatsText).toMatch(/^Balcony · Row E/);
    expect(together.note).toMatch(/less in total/);
  });
  it("works when every seat the fan picked was taken", () => {
    const { layout } = map(["A4", "A5"]);
    const regroup = planRegroup(layout, {
      lostIds: ids("A4", "A5"),
      keptIds: [],
    });
    expect(regroup.choices.map((c) => c.id)).not.toContain("fewer");
    expect(regroup.choices[0]).toMatchObject({
      id: "together",
      recommended: true,
    });
  });
  it("says how many are missing when the event is nearly sold out", () => {
    const { layout } = map([], ["C2", "F7"]);
    const regroup = planRegroup(layout, {
      lostIds: ids("C3", "C4"),
      keptIds: ids("C2"),
    });
    expect(regroup.short).toBe(1);
    expect(regroup.choices[0].plan.seats.map(short).sort()).toEqual([
      "C2",
      "F7",
    ]);
  });
  it("offers a single-ticket fan the three closest seats, said from the seat they lost", () => {
    const { layout } = map(["A5"]);
    const regroup = planRegroup(layout, { lostIds: ids("A5"), keptIds: [] });
    expect(regroup.choices.map((c) => c.title)).toEqual([
      "Same row, 1 seat along",
      "Same row, 1 seat along",
      "1 row further back",
    ]);
    expect(regroup.choices.map((c) => c.seatsText)).toEqual([
      "Floor · Row A · Seat 4",
      "Floor · Row A · Seat 6",
      "Floor · Row B · Seat 5",
    ]);
    expect(new Set(regroup.choices.map((c) => c.key)).size).toBe(3);
    expect(regroup.choices[0].recommended).toBe(true);
  });
  it("only offers to continue when nothing else is free", () => {
    const { layout } = map([], ["B7"]);
    const regroup = planRegroup(layout, {
      lostIds: ids("B8"),
      keptIds: ids("B7"),
    });
    expect(regroup.choices).toHaveLength(1);
    expect(regroup.choices[0]).toMatchObject({
      id: "fewer",
      recommended: true,
    });
  });
});
