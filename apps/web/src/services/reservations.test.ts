import { beforeEach, describe, expect, it } from "vitest";
import { reservationsService as service } from "./reservations.service";
import { seatsService } from "./seats.service";
import {
  getState,
  MOCK_STORAGE_KEY,
  resetMockState,
  setMockScenario,
  writeState,
} from "./mocks/state";
const eventId = "after-hours";
async function seatIds() {
  return (await seatsService.getEventSeats(eventId))
    .filter((s) => s.status === "AVAILABLE")
    .slice(0, 2)
    .map((s) => s.seatId);
}
beforeEach(resetMockState);
describe("active holds", () => {
  it("lists only the fan's unexpired active holds, soonest first", async () => {
    const [a, b, c] = (await seatsService.getEventSeats(eventId))
      .filter((s) => s.status === "AVAILABLE")
      .map((s) => s.seatId);
    const later = await service.createReservation(eventId, [a]);
    const sooner = await service.createReservation(eventId, [b]);
    const cancelled = await service.createReservation(eventId, [c]);
    await service.cancelReservation(cancelled.id);
    const s = getState();
    s.reservations.find((r) => r.id === sooner.id)!.expiresAt = new Date(
      Date.now() + 60_000,
    ).toISOString();
    s.reservations.push({
      ...later,
      id: "someone-else",
      userId: "another-fan",
    });
    s.reservations.push({
      ...later,
      id: "ran-out",
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    writeState(s);
    expect((await service.getActiveReservations()).map((r) => r.id)).toEqual([
      sooner.id,
      later.id,
    ]);
  });
});
describe("mock reservation lifecycle", () => {
  it("creates a ten-minute hold, persists it, and rejects a second hold for its seats", async () => {
    const ids = await seatIds();
    const reservation = await service.createReservation(eventId, ids);
    expect(
      Date.parse(reservation.expiresAt) - Date.parse(reservation.createdAt),
    ).toBe(600000);
    const stored = JSON.parse(localStorage.getItem(MOCK_STORAGE_KEY)!);
    expect(stored.reservations[0].expiresAt).toBe(reservation.expiresAt);
    expect((await service.getReservation(reservation.id)).expiresAt).toBe(
      reservation.expiresAt,
    );
    await expect(service.createReservation(eventId, ids)).rejects.toMatchObject(
      { code: "SEAT_UNAVAILABLE" },
    );
  });
  it("does not partially hold a request containing a sold seat", async () => {
    const seats = await seatsService.getEventSeats(eventId);
    await expect(
      service.createReservation(eventId, [
        seats[0].seatId,
        seats.find((s) => s.status === "SOLD")!.seatId,
      ]),
    ).rejects.toMatchObject({ code: "SEAT_UNAVAILABLE" });
    expect(getState().reservations).toHaveLength(0);
  });
  it("cancels and releases held seats", async () => {
    const ids = await seatIds();
    const reservation = await service.createReservation(eventId, ids);
    expect((await service.cancelReservation(reservation.id)).status).toBe(
      "CANCELLED",
    );
    expect(
      (await seatsService.getEventSeats(eventId))
        .filter((s) => ids.includes(s.seatId))
        .every((s) => s.status === "AVAILABLE"),
    ).toBe(true);
    await expect(
      service.confirmReservation(reservation.id, "cancelled-key"),
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
  });
  it("expires from the timestamp and prevents confirmation", async () => {
    const reservation = await service.createReservation(
      eventId,
      await seatIds(),
    );
    const state = getState();
    state.reservations[0].expiresAt = new Date(Date.now() - 1000).toISOString();
    writeState(state);
    await expect(
      service.confirmReservation(reservation.id, "expired-key"),
    ).rejects.toMatchObject({ code: "RESERVATION_EXPIRED" });
    expect((await service.getReservation(reservation.id)).status).toBe(
      "EXPIRED",
    );
    expect(getState().tickets).toHaveLength(1);
  });
  it("confirms exactly once for simultaneous calls with the same request key", async () => {
    const r = await service.createReservation(eventId, await seatIds());
    const [first, second] = await Promise.all([
      service.confirmReservation(r.id, "same-key"),
      service.confirmReservation(r.id, "same-key"),
    ]);
    expect(first.id).toBe(second.id);
    expect(
      getState().orders.filter((o) => o.reservationId === r.id),
    ).toHaveLength(1);
    expect(
      getState().tickets.filter((t) => t.orderId === first.id),
    ).toHaveLength(2);
    expect(
      (await seatsService.getEventSeats(eventId))
        .filter((s) => r.seatIds.includes(s.seatId))
        .every((s) => s.status === "SOLD"),
    ).toBe(true);
    await expect(
      service.confirmReservation(r.id, "different-key"),
    ).rejects.toMatchObject({ code: "DUPLICATE_CONFIRMATION" });
  });
  it.each(["SEAT_UNAVAILABLE", "NETWORK_ERROR", "INVALID_REQUEST"] as const)(
    "supports a deterministic %s failure",
    async (scenario) => {
      const ids = await seatIds();
      setMockScenario(scenario);
      await expect(
        service.createReservation(eventId, ids),
      ).rejects.toMatchObject({ code: scenario });
      expect(getState().reservations).toHaveLength(0);
      expect((await service.createReservation(eventId, ids)).status).toBe(
        "ACTIVE",
      );
    },
  );
  it("supports deterministic expired and duplicate confirmations", async () => {
    const r = await service.createReservation(eventId, await seatIds());
    setMockScenario("DUPLICATE_CONFIRMATION");
    await expect(service.confirmReservation(r.id, "key")).rejects.toMatchObject(
      { code: "DUPLICATE_CONFIRMATION" },
    );
    setMockScenario("RESERVATION_EXPIRED");
    await expect(service.confirmReservation(r.id, "key")).rejects.toMatchObject(
      { code: "RESERVATION_EXPIRED" },
    );
  });
  it("rejects empty, repeated, and oversized seat requests", async () => {
    const ids = await seatIds();
    for (const invalid of [[], [ids[0], ids[0]], Array(9).fill(ids[0])])
      await expect(
        service.createReservation(eventId, invalid),
      ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
  });
});
