import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { LabSeat, LabVerification } from "../lab";
import {
  offerFor,
  sandboxLayout,
  summarizeGroups,
  type GroupFan,
  type GroupRound,
  type GroupRunResult,
} from "../groups";
import { RaceView, Suggester } from "./group-lab";

const seats: LabSeat[] = ["A", "B", "C", "D", "E"].flatMap((row) =>
  Array.from({ length: 10 }, (_, i) => ({
    seatId: `s-${row}-${i + 1}`,
    row,
    number: String(i + 1),
  })),
);
const id = (label: string) => `s-${label[0]}-${label.slice(1)}`;
const ids = (...labels: string[]) => labels.map(id);

/** Fan 1 (three seats) beats fan 2 (a pair) to A6; fan 2 moves to A7-A8. */
function race(): GroupRunResult {
  const fans: GroupFan[] = [
    { fan: 1, size: 3, wanted: ids("A4", "A5", "A6") },
    { fan: 2, size: 2, wanted: ids("A6", "A7") },
  ];
  const after1 = { [id("A4")]: 1, [id("A5")]: 1, [id("A6")]: 1 };
  const offer = offerFor(sandboxLayout(seats, after1), 2, ids("A6", "A7"));
  const rounds: GroupRound[] = [
    {
      round: 1,
      holders: after1,
      offers: [offer],
      attempts: [
        { fan: 1, seatIds: fans[0].wanted, won: true, outcome: "HELD", ms: 20 },
        {
          fan: 2,
          seatIds: fans[1].wanted,
          won: false,
          outcome: "SEAT_UNAVAILABLE",
          ms: 25,
        },
      ],
    },
    {
      round: 2,
      holders: { ...after1, [id("A7")]: 2, [id("A8")]: 2 },
      offers: [],
      attempts: [
        {
          fan: 2,
          seatIds: ids("A7", "A8"),
          won: true,
          outcome: "HELD",
          ms: 18,
        },
      ],
    },
  ];
  return {
    runId: "run",
    fans,
    seats,
    rounds,
    summary: summarizeGroups(fans, rounds, 120),
    verification: {
      seatsInTwoHolds: 0,
      partialHolds: 0,
      passed: true,
    } as LabVerification,
  };
}

describe("group seating lab", () => {
  it("tells a refused fan's story and shows what they were offered", () => {
    const onView = vi.fn();
    render(
      <Suggester result={race()} view={{ round: 1, fan: 2 }} onView={onView} />,
    );
    expect(
      screen.getByText(/so the database held nothing for fan 2/),
    ).toHaveTextContent(
      "Asked for Row A · Seats 6–7. Fan 1 got Row A · Seat 6 a moment earlier, so the database held nothing for fan 2.",
    );
    const keep = screen.getByRole("radio", {
      name: /Keep your seat and sit together/,
    });
    expect(keep).toBeChecked();
    expect(keep.closest("label")).toHaveTextContent("Fan 2 took this");
    expect(keep.closest("label")).toHaveTextContent(
      "Lab floor · Row A · Seats 7–8",
    );
    // Looking at another option doesn't change what the fan took.
    fireEvent.click(
      screen.getByRole("radio", { name: /Buy only the seat still available/ }),
    );
    expect(keep).not.toBeChecked();
    expect(screen.getByText(/Round 2: fan 2 held/)).toHaveTextContent(
      "Round 2: fan 2 held Row A · Seats 7–8.",
    );
    fireEvent.click(screen.getByRole("button", { name: /See round 2/ }));
    expect(onView).toHaveBeenCalledWith({ round: 2, fan: 2 });
  });
  it("says a fan who got their seats straight away needs no suggestion", () => {
    render(
      <Suggester
        result={race()}
        view={{ round: 1, fan: 1 }}
        onView={vi.fn()}
      />,
    );
    expect(screen.getByText(/straight away/)).toHaveTextContent(
      "Got Row A · Seats 4–6 straight away, all together.",
    );
  });
  it("lists only the refused fans of a round, as buttons", () => {
    const onView = vi.fn();
    render(
      <RaceView
        result={race()}
        view={{ round: 1, fan: 2 }}
        onView={onView}
        racesLeft={2}
      />,
    );
    expect(screen.getByText(/NO GROUP SPLIT/)).toBeInTheDocument();
    expect(screen.getByText(/2 of 2 groups seated/)).toHaveTextContent(
      "2 races left",
    );
    const refused = screen.getByRole("list", {
      name: "Fans refused in round 1",
    });
    const buttons = within(refused).getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveTextContent("22 seats");
    fireEvent.click(screen.getByRole("button", { name: /Round 2/ }));
    expect(onView).toHaveBeenCalledWith({ round: 2, fan: 2 });
  });
});
