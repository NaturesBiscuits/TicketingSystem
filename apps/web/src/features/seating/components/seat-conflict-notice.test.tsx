import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { previewSeats } from "../lib/preview";
import { SeatConflictNotice } from "./seat-conflict-notice";
import { SeatMap } from "./seat-map";
import type { Venue } from "@/types/domain";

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
      rows: ["A"],
      seatsPerRow: 4,
      defaultPrice: 1,
    },
  ],
};

describe("seat conflicts", () => {
  it("names the seat another fan took and opens the group options", () => {
    const seats = previewSeats(venue);
    seats[1].status = "HELD";
    const onReview = vi.fn();
    const onDismiss = vi.fn();
    render(
      <SeatConflictNotice
        seats={seats}
        lostSeatIds={[seats[1].seatId]}
        keptSeatIds={[seats[0].seatId]}
        onReview={onReview}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Row A · Seat 2 was just taken by another fan. You still have 1 of your 2 seats. Nothing has been held yet.",
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Keep my group together/ }),
    );
    expect(onReview).toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss and keep the seats I have" }),
    );
    expect(onDismiss).toHaveBeenCalled();
  });
  it("marks seats other fans have selected, for screen readers too", () => {
    const seats = previewSeats(venue);
    render(
      <SeatMap
        venue={venue}
        seats={seats}
        othersSelecting={{ [seats[0].seatId]: 2 }}
      />,
    );
    const seat = screen.getByRole("button", { name: /row A, seat 1,/ });
    expect(seat).toHaveClass("seat-contested");
    expect(seat).toHaveAccessibleName(/2 other fans have it selected/);
    expect(screen.getByText("Another fan is looking")).toBeInTheDocument();
  });
});
