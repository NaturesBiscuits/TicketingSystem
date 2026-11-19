import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SeatMap } from "./seat-map";
import { previewSeats } from "../lib/preview";
import { useBookingStore } from "@/stores/booking.store";
import type { Venue } from "@/types/domain";
const venue: Venue = {
  id: "test",
  name: "Test venue",
  city: "Manila",
  address: "Test address",
  description: "Test venue",
  sections: [
    {
      id: "floor",
      name: "Floor",
      rows: ["A"],
      seatsPerRow: 3,
      defaultPrice: 10000,
    },
  ],
};
beforeEach(() => useBookingStore.getState().clear());
describe("seat selection", () => {
  it("allows available seats and disables held and sold seats", () => {
    const seats = previewSeats(venue);
    seats[1].status = "HELD";
    seats[2].status = "SOLD";
    const toggle = vi.fn();
    render(<SeatMap venue={venue} seats={seats} onToggle={toggle} />);
    const available = screen.getByRole("button", { name: /row A, seat 1/ });
    fireEvent.click(available);
    expect(toggle).toHaveBeenCalledWith(seats[0].seatId);
    for (const number of [2, 3]) {
      const disabled = screen.getByRole("button", {
        name: new RegExp(`row A, seat ${number}`),
      });
      expect(disabled).toBeDisabled();
      fireEvent.click(disabled);
    }
    expect(toggle).toHaveBeenCalledTimes(1);
  });
  it("keeps selected state separate from availability and supports the keyboard", async () => {
    const seats = previewSeats(venue);
    const toggle = vi.fn();
    render(
      <SeatMap
        venue={venue}
        seats={seats}
        selectedSeatIds={[seats[0].seatId]}
        onToggle={toggle}
      />,
    );
    const selected = screen.getByRole("button", { name: /row A, seat 1/ });
    expect(selected).toHaveAttribute("aria-pressed", "true");
    expect(seats[0].status).toBe("AVAILABLE");
    selected.focus();
    await userEvent.keyboard(" ");
    expect(toggle).toHaveBeenCalledWith(seats[0].seatId);
  });
  it("marks sold seats the fan owns and only then shows the key", () => {
    const seats = previewSeats(venue);
    seats[1].status = "SOLD";
    seats[2].status = "SOLD";
    const { rerender } = render(<SeatMap venue={venue} seats={seats} />);
    expect(screen.queryByText("Your ticket")).not.toBeInTheDocument();
    rerender(
      <SeatMap venue={venue} seats={seats} ownedSeatIds={[seats[1].seatId]} />,
    );
    expect(screen.getByText("Your ticket")).toBeInTheDocument();
    const mine = screen.getByRole("button", { name: /seat 2, .*your ticket/ });
    expect(mine).toHaveClass("seat-owned");
    expect(mine).toBeDisabled();
    const theirs = screen.getByRole("button", { name: /row A, seat 3/ });
    expect(theirs).not.toHaveClass("seat-owned");
    expect(theirs).not.toHaveAccessibleName(/your ticket/);
  });
  it("caps local selection, clears unavailable selections, and isolates different events", () => {
    for (let i = 0; i < 10; i++)
      useBookingStore.getState().toggleSeat("one", String(i));
    expect(useBookingStore.getState().selectedSeatIds).toHaveLength(8);
    useBookingStore.getState().reconcile("one", ["1", "2"]);
    expect(useBookingStore.getState().selectedSeatIds).toEqual(["1", "2"]);
    useBookingStore.getState().toggleSeat("two", "new-seat");
    expect(useBookingStore.getState().selectedSeatIds).toEqual(["new-seat"]);
  });
});
