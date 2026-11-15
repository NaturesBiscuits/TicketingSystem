import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CheckoutPage } from "./checkout-page";
import { reservationsService, seatsService } from "@/services";
import { getState, resetMockState, writeState } from "@/services/mocks/state";
import { createTestWrapper } from "@/test/test-provider";
const { push, replace } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));
beforeEach(resetMockState);
async function setup() {
  const seats = await seatsService.getEventSeats("after-hours");
  const r = await reservationsService.createReservation("after-hours", [
    seats[0].seatId,
  ]);
  const { wrapper } = createTestWrapper();
  return { r, wrapper };
}
describe("checkout", () => {
  it("ignores duplicate confirm clicks and creates one order", async () => {
    const { r, wrapper } = await setup();
    const spy = vi.spyOn(reservationsService, "confirmReservation");
    render(<CheckoutPage reservationId={r.id} />, { wrapper });
    const button = await screen.findByRole("button", {
      name: /Confirm booking/,
    });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(
        expect.stringMatching(/^\/orders\/.+\/confirmation$/),
      ),
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(
      getState().orders.filter((o) => o.reservationId === r.id),
    ).toHaveLength(1);
  });
  it("cancels the reservation and returns to the event", async () => {
    const { r, wrapper } = await setup();
    render(<CheckoutPage reservationId={r.id} />, { wrapper });
    fireEvent.click(
      await screen.findByRole("button", { name: "Cancel reservation" }),
    );
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith(
        "/events/after-hours?cancelled=true",
      ),
    );
    expect((await reservationsService.getReservation(r.id)).status).toBe(
      "CANCELLED",
    );
  });
  it("disables confirmation for expired reservations", async () => {
    const { r, wrapper } = await setup();
    const state = getState();
    state.reservations[0].expiresAt = new Date(Date.now() - 1000).toISOString();
    writeState(state);
    render(<CheckoutPage reservationId={r.id} />, { wrapper });
    const button = await screen.findByRole("button", {
      name: /Confirm booking/,
    });
    expect(button).toBeDisabled();
    expect(
      await screen.findByText("Your reservation has expired."),
    ).toBeInTheDocument();
  });
});
