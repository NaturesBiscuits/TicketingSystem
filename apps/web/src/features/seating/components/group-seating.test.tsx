import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { EventSeat, Venue } from "@/types/domain";
import { previewSeats } from "../lib/preview";
import { GroupSeatingDialog } from "./group-seating-dialog";
import { GroupFinder } from "./group-finder";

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
      seatsPerRow: 8,
      defaultPrice: 2000,
    },
  ],
};
const id = (label: string) => `v-floor-${label[0]}-${label.slice(1)}`;
const withTaken = (...labels: string[]): EventSeat[] =>
  previewSeats(venue).map((s) =>
    labels.includes(`${s.seat.row}${s.seat.number}`)
      ? { ...s, status: "HELD" as const }
      : s,
  );

describe("group seating pop-up", () => {
  it("fan 2 lost A1 to fan 1: offers A3 + A4 together before holding anything", () => {
    const onHold = vi.fn();
    render(
      <GroupSeatingDialog
        open
        onOpenChange={() => {}}
        venue={venue}
        seats={withTaken("A1", "A2")}
        lostSeatIds={[id("A1")]}
        keptSeatIds={[id("A3")]}
        onHold={onHold}
      />,
    );
    const dialog = screen.getByRole("dialog", {
      name: "KEEP YOUR GROUP TOGETHER.",
    });
    expect(dialog).toHaveTextContent(
      "Row A · Seat 1 was just taken by another fan. You were booking 2 seats, and nothing has been held yet.",
    );
    const keep = within(dialog).getByRole("radio", {
      name: /Keep your seat and sit together/,
    });
    expect(keep).toBeChecked();
    expect(keep.closest("label")).toHaveTextContent("Best match");
    expect(keep.closest("label")).toHaveTextContent(
      "Floor · Row A · Seats 3–4",
    );
    fireEvent.click(screen.getByRole("button", { name: /Hold 2 seats/ }));
    expect(onHold).toHaveBeenCalledWith([id("A3"), id("A4")], "keep");
  });
  it("lets the fan carry on with fewer seats on purpose", () => {
    const onHold = vi.fn();
    render(
      <GroupSeatingDialog
        open
        onOpenChange={() => {}}
        venue={venue}
        seats={withTaken("A1", "A2")}
        lostSeatIds={[id("A1")]}
        keptSeatIds={[id("A3")]}
        onHold={onHold}
      />,
    );
    fireEvent.click(
      screen.getByRole("radio", { name: /Buy only the seat still available/ }),
    );
    expect(
      screen.getByText("1 person in your group would need to book separately."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Hold 1 seat/ }));
    expect(onHold).toHaveBeenCalledWith([id("A3")], "fewer");
  });
  it("can be closed to pick seats on the map instead", () => {
    const onOpenChange = vi.fn();
    render(
      <GroupSeatingDialog
        open
        onOpenChange={onOpenChange}
        venue={venue}
        seats={withTaken("A4")}
        lostSeatIds={[id("A4")]}
        keptSeatIds={[id("A5")]}
        onHold={() => {}}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "I’ll pick on the map" }),
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("find seats together", () => {
  // The people counter is an <output> (also a status), so find the result.
  const result = () =>
    screen.getAllByRole("status").find((el) => el.tagName !== "OUTPUT")!;
  it("selects the best seats for the group, then other options on request", () => {
    const onPick = vi.fn();
    const seats = previewSeats(venue);
    const { rerender } = render(
      <GroupFinder
        venue={venue}
        seats={seats}
        selectedSeatIds={[]}
        onPick={onPick}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "More people" }));
    fireEvent.click(screen.getByRole("button", { name: "More people" }));
    expect(screen.getByLabelText("People in your group")).toHaveTextContent(
      "4",
    );
    fireEvent.click(screen.getByRole("button", { name: /Find seats/ }));
    const first = onPick.mock.calls[0][0] as string[];
    expect(first).toEqual([id("A3"), id("A4"), id("A5"), id("A6")]);
    rerender(
      <GroupFinder
        venue={venue}
        seats={seats}
        selectedSeatIds={first}
        onPick={onPick}
      />,
    );
    expect(result()).toHaveTextContent("4 seats side by side");
    expect(result()).toHaveTextContent("Floor · Row A · Seats 3–6");
    fireEvent.click(screen.getByRole("button", { name: /Try another/ }));
    const second = onPick.mock.calls[1][0] as string[];
    expect(second.some((s) => first.includes(s))).toBe(false);
  });
  it("says so when no seats are free", () => {
    const seats = previewSeats(venue).map((s) => ({
      ...s,
      status: "SOLD" as const,
    }));
    render(
      <GroupFinder
        venue={venue}
        seats={seats}
        selectedSeatIds={[]}
        onPick={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Find seats/ }));
    expect(result()).toHaveTextContent("No free seats right now.");
  });
});
