import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { createTestWrapper } from "@/test/test-provider";
import type { Ticket } from "@/types/domain";

const mocks = vi.hoisted(() => ({ getTicketPass: vi.fn() }));
vi.mock("@/services", () => ({
  ticketsService: { getTicketPass: mocks.getTicketPass },
}));

import { TicketPass } from "./ticket-pass";

const ticket: Ticket = {
  id: "t1",
  orderId: "o1",
  userId: "u1",
  eventId: "e1",
  status: "VALID",
  issuedAt: "2026-11-18T05:30:00.000Z",
  seat: { seatId: "s1", sectionName: "Floor", row: "A", number: 3, price: 1 },
};

describe("ticket pass", () => {
  it("renders a scannable QR for a valid pass", async () => {
    mocks.getTicketPass.mockResolvedValue({
      code: "TKT1.t1.secret",
      status: "VALID",
      usedAt: null,
      gate: null,
    });
    render(<TicketPass ticket={ticket} />, {
      wrapper: createTestWrapper().wrapper,
    });
    expect(
      await screen.findByTitle("Entry code for ticket t1"),
    ).toBeInTheDocument();
    expect(screen.getByText(/It works once/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Copy entry code/ }),
    ).toBeInTheDocument();
  });
  it("stamps a used pass with the gate that let the fan in", async () => {
    mocks.getTicketPass.mockResolvedValue({
      code: "TKT1.t1.secret",
      status: "USED",
      usedAt: "2026-11-18T11:42:00.000Z",
      gate: "Gate A",
    });
    render(<TicketPass ticket={ticket} />, {
      wrapper: createTestWrapper().wrapper,
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      /CHECKED IN\s*Gate A/,
    );
    expect(screen.queryByRole("button", { name: /Copy/ })).toBeNull();
  });
});
