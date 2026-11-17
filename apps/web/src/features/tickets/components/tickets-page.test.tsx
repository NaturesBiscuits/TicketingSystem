import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { createTestWrapper } from "@/test/test-provider";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  getUserTickets: vi.fn(),
  getWishlist: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/services", () => ({
  dataSource: "supabase",
  authService: { getUser: mocks.getUser },
  ticketsService: { getUserTickets: mocks.getUserTickets },
  wishlistService: { getWishlist: mocks.getWishlist },
  eventsService: { getEventById: vi.fn() },
}));

import { TicketsPage } from "./tickets-page";

describe("my tickets (real accounts)", () => {
  it("blurs the page and asks a signed-out visitor to sign in", async () => {
    mocks.getUser.mockResolvedValue(null);
    render(<TicketsPage />, { wrapper: createTestWrapper().wrapper });
    expect(
      await screen.findByRole("heading", {
        name: "SIGN UP TO SEE YOUR BOUGHT TICKETS.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Sign in to see your tickets" }),
    ).toHaveAttribute("href", "/login?next=%2Fmy-tickets");
    // Nothing private is requested while signed out.
    expect(mocks.getUserTickets).not.toHaveBeenCalled();
    expect(mocks.getWishlist).not.toHaveBeenCalled();
  });
  it("shows the fan's tickets and a wishlist tab when signed in", async () => {
    mocks.getUser.mockResolvedValue({
      id: "u1",
      name: "Alex Reyes",
      email: "alex@example.com",
      role: "CUSTOMER",
    });
    mocks.getUserTickets.mockResolvedValue([]);
    render(<TicketsPage />, { wrapper: createTestWrapper().wrapper });
    expect(
      await screen.findByText("Your calendar has room."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Wishlist/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("SIGN UP TO SEE YOUR BOUGHT TICKETS."),
    ).toBeNull();
  });
});
