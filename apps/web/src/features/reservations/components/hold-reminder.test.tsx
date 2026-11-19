import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HoldReminder } from "./hold-reminder";
import { createTestWrapper } from "@/test/test-provider";
import { reservationsService } from "@/services/reservations.service";
import { seatsService } from "@/services/seats.service";
import { resetMockState } from "@/services/mocks/state";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

async function holdTwoSeats() {
  const ids = (await seatsService.getEventSeats("after-hours"))
    .filter((s) => s.status === "AVAILABLE")
    .slice(0, 2)
    .map((s) => s.seatId);
  return reservationsService.createReservation("after-hours", ids);
}

beforeEach(() => {
  resetMockState();
  pathname = "/";
});

describe("hold reminder", () => {
  it("shows nothing when the fan has no hold", async () => {
    const { wrapper } = createTestWrapper();
    render(<HoldReminder />, { wrapper });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("follows the fan around with a countdown and a way back to checkout", async () => {
    const hold = await holdTwoSeats();
    pathname = "/venues";
    const { wrapper } = createTestWrapper();
    render(<HoldReminder />, { wrapper });
    const reminder = await screen.findByRole("complementary", {
      name: "Seats on hold",
    });
    expect(reminder).toHaveTextContent("2 seats on hold");
    expect(reminder).toHaveTextContent(/0?9:\d\d|10:00/);
    // Seats are grouped by section, one chip per seat.
    const chips = [...reminder.querySelectorAll(".hold-seat-chip")].map(
      (chip) => chip.textContent,
    );
    expect(chips).toEqual(
      hold.items.map((item) => `${item.row}${item.number}`),
    );
    expect(
      [...reminder.querySelectorAll(".hold-seat-section")].map(
        (s) => s.textContent,
      ),
    ).toEqual([...new Set(hold.items.map((item) => item.sectionName))]);
    expect(
      screen.getByRole("link", { name: /Finish checkout/ }),
    ).toHaveAttribute("href", `/checkout/${hold.id}`);

    await userEvent.click(screen.getByRole("button", { expanded: true }));
    expect(
      screen.queryByRole("link", { name: /Finish checkout/ }),
    ).not.toBeInTheDocument();
    expect(reminder).toHaveTextContent("2 seats on hold");
  });

  it("gives every hold its own countdown and checkout link", async () => {
    const first = await holdTwoSeats();
    const second = await holdTwoSeats();
    const { wrapper } = createTestWrapper();
    render(<HoldReminder />, { wrapper });
    const reminder = await screen.findByRole("complementary", {
      name: "Seats on hold",
    });
    expect(reminder).toHaveTextContent("2 holds");
    const rows = await screen.findAllByRole("listitem");
    expect(rows).toHaveLength(2);
    for (const row of rows)
      expect(row.querySelector("time")).toHaveAccessibleName(
        /left to check out/,
      );
    expect(
      screen
        .getAllByRole("link", { name: /Finish checkout/ })
        .map((link) => link.getAttribute("href")),
    ).toEqual([`/checkout/${first.id}`, `/checkout/${second.id}`]);
    expect(reminder).not.toHaveTextContent(/more hold/);
  });

  it("stays out of the way on that hold's own checkout page", async () => {
    const hold = await holdTwoSeats();
    pathname = `/checkout/${hold.id}`;
    const { wrapper } = createTestWrapper();
    render(<HoldReminder />, { wrapper });
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });
});
