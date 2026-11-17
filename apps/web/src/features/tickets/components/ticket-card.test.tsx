import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TicketCard } from "./ticket-card";
import { eventListing } from "@/services/mocks/selectors";
import { getState, resetMockState } from "@/services/mocks/state";
import { dateTime } from "@/lib/utils";
import type { Ticket } from "@/types/domain";

describe("ticket card", () => {
  it("shows when the ticket was bought", () => {
    resetMockState();
    const state = getState();
    const event = eventListing(state, state.events[0]);
    const ticket: Ticket = {
      id: "t1",
      orderId: "o1",
      userId: "u1",
      eventId: event.id,
      status: "VALID",
      issuedAt: "2026-11-18T05:30:00.000Z",
      seat: {
        seatId: "s1",
        sectionName: "Floor",
        row: "A",
        number: 3,
        price: 450000,
      },
    };
    render(<TicketCard ticket={ticket} event={event} />);
    const purchased = screen.getByText(dateTime(ticket.issuedAt));
    expect(purchased).toHaveAttribute("dateTime", ticket.issuedAt);
    expect(purchased.parentElement).toHaveTextContent(/^Purchased/);
  });
});
