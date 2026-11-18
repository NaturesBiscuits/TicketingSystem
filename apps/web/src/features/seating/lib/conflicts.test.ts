import { beforeEach, describe, expect, it } from "vitest";
import type { Venue } from "@/types/domain";
import { useBookingStore } from "@/stores/booking.store";
import { previewSeats } from "./preview";
import { seatLabel, suggestAlternatives } from "./alternatives";
import { summarizePresence } from "./presence";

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
      rows: ["A", "B"],
      seatsPerRow: 5,
      defaultPrice: 1,
    },
    { id: "box", name: "Box", rows: ["C"], seatsPerRow: 5, defaultPrice: 1 },
  ],
};
const id = (section: string, row: string, n: number) =>
  `v-${section}-${row}-${n}`;

describe("seat alternatives", () => {
  it("suggests the nearest free seat in the same row first", () => {
    const seats = previewSeats(venue);
    seats.find((s) => s.seatId === id("floor", "A", 3))!.status = "HELD";
    const [pick] = suggestAlternatives(
      seats,
      [id("floor", "A", 3)],
      [id("floor", "A", 2)],
    );
    // A2 is already the fan's, so the closest free seat is A4.
    expect(seatLabel(pick)).toBe("Row A · Seat 4");
  });
  it("moves to the next row before another section, and never suggests a seat twice", () => {
    const seats = previewSeats(venue);
    for (const s of seats) if (s.seat.row === "A") s.status = "SOLD";
    const picks = suggestAlternatives(
      seats,
      [id("floor", "A", 1), id("floor", "A", 2)],
      [],
    );
    expect(picks.map(seatLabel)).toEqual(["Row B · Seat 1", "Row B · Seat 2"]);
    expect(new Set(picks.map((p) => p.seatId)).size).toBe(2);
  });
  it("returns nothing when no seat is free", () => {
    const seats = previewSeats(venue).map((s) => ({
      ...s,
      status: "SOLD" as const,
    }));
    expect(suggestAlternatives(seats, [id("floor", "A", 1)], [])).toEqual([]);
  });
});

describe("live presence summary", () => {
  it("counts every open map and only other fans' selections", () => {
    const state = summarizePresence(
      {
        me: [{ seats: ["a1"] }],
        fan2: [{ seats: ["a1", "a2"] }],
        // The same viewer reported twice still counts once.
        fan3: [{ seats: ["a2"] }, { seats: ["a2"] }],
      },
      "me",
    );
    expect(state.viewers).toBe(3);
    expect(state.othersSelecting).toEqual({ a1: 1, a2: 2 });
  });
  it("counts this viewer even before its own presence arrives", () => {
    expect(summarizePresence({}, "me")).toEqual({
      viewers: 1,
      othersSelecting: {},
    });
  });
});

describe("booking store: seats lost to other fans", () => {
  beforeEach(() => useBookingStore.getState().clear());
  it("remembers which selected seats were taken, then offers replacements", () => {
    const store = useBookingStore.getState();
    store.toggleSeat("e1", "a1");
    store.toggleSeat("e1", "a2");
    useBookingStore.getState().reconcile("e1", ["a2", "a3"]);
    expect(useBookingStore.getState().selectedSeatIds).toEqual(["a2"]);
    expect(useBookingStore.getState().lostSeatIds).toEqual(["a1"]);
    useBookingStore.getState().addSeats("e1", ["a3"]);
    expect(useBookingStore.getState().selectedSeatIds).toEqual(["a2", "a3"]);
    expect(useBookingStore.getState().lostSeatIds).toEqual([]);
  });
  it("ignores availability for another event and caps at eight seats", () => {
    const store = useBookingStore.getState();
    store.toggleSeat("e1", "a1");
    store.reconcile("e2", []);
    expect(useBookingStore.getState().lostSeatIds).toEqual([]);
    store.addSeats("e1", ["b1", "b2", "b3", "b4", "b5", "b6", "b7", "b8"]);
    expect(useBookingStore.getState().selectedSeatIds).toHaveLength(8);
  });
});
