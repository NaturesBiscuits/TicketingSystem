import { beforeEach, describe, expect, it } from "vitest";
import { useBookingStore } from "@/stores/booking.store";
import { summarizePresence } from "./presence";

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
  it("counts a seat picked by hand as replacing a lost one", () => {
    const store = useBookingStore.getState();
    store.toggleSeat("e1", "a1");
    store.toggleSeat("e1", "a2");
    store.toggleSeat("e1", "a3");
    useBookingStore.getState().reconcile("e1", ["a3", "b1", "b2"]);
    expect(useBookingStore.getState().lostSeatIds).toEqual(["a1", "a2"]);
    useBookingStore.getState().toggleSeat("e1", "b1");
    // Still one short of the group of three.
    expect(useBookingStore.getState().lostSeatIds).toEqual(["a2"]);
    useBookingStore.getState().toggleSeat("e1", "b2");
    expect(useBookingStore.getState().lostSeatIds).toEqual([]);
    expect(useBookingStore.getState().selectedSeatIds).toEqual([
      "a3",
      "b1",
      "b2",
    ]);
  });
  it("swaps in a whole group plan and forgets the lost seats", () => {
    const store = useBookingStore.getState();
    store.toggleSeat("e1", "a1");
    store.toggleSeat("e1", "a2");
    useBookingStore.getState().reconcile("e1", ["a2"]);
    useBookingStore.getState().replaceSelection("e1", ["c1", "c2", "c2"]);
    expect(useBookingStore.getState().selectedSeatIds).toEqual(["c1", "c2"]);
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
