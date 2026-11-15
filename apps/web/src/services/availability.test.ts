import { beforeEach, describe, expect, it, vi } from "vitest";
import { availabilityService } from "./availability.service";
import { reservationsService } from "./reservations.service";
import { getState, resetMockState, writeState } from "./mocks/state";
beforeEach(resetMockState);
describe("availability subscription", () => {
  it("emits hold, release, sale, expiration, and reconnection updates", async () => {
    const callback = vi.fn();
    const stop = availabilityService.subscribe("after-hours", callback);
    const ids = ["harbor-arena-floor-A-1"];
    const first = await reservationsService.createReservation(
      "after-hours",
      ids,
    );
    expect(callback).toHaveBeenCalledWith({
      type: "SEAT_HELD",
      eventId: "after-hours",
    });
    await reservationsService.cancelReservation(first.id);
    expect(callback).toHaveBeenCalledWith({
      type: "SEAT_RELEASED",
      eventId: "after-hours",
    });
    const second = await reservationsService.createReservation(
      "after-hours",
      ids,
    );
    await reservationsService.confirmReservation(second.id, "sale-key");
    expect(callback).toHaveBeenCalledWith({
      type: "SEAT_SOLD",
      eventId: "after-hours",
    });
    await reservationsService.createReservation("after-hours", [
      "harbor-arena-floor-A-2",
    ]);
    const state = getState();
    state.reservations.at(-1)!.expiresAt = new Date(
      Date.now() - 1,
    ).toISOString();
    writeState(state);
    getState();
    expect(callback).toHaveBeenCalledWith({
      type: "RESERVATION_EXPIRED",
      eventId: "after-hours",
    });
    window.dispatchEvent(new Event("online"));
    expect(callback).toHaveBeenCalledWith({
      type: "RECONNECTED",
      eventId: "after-hours",
    });
    stop();
    callback.mockClear();
    window.dispatchEvent(new Event("online"));
    expect(callback).not.toHaveBeenCalled();
  });
});
