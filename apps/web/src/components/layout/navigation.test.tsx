import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Navigation } from "./navigation";
vi.mock("next/navigation", () => ({
  usePathname: () => "/events/after-hours",
}));
describe("navigation", () => {
  it("links the primary pages and marks the current section", () => {
    render(<Navigation />);
    expect(screen.getByRole("link", { name: "Discover" })).toHaveAttribute(
      "href",
      "/events",
    );
    expect(screen.getByRole("link", { name: "Discover" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Venues" })).toHaveAttribute(
      "href",
      "/venues",
    );
    expect(screen.getByRole("link", { name: "My tickets" })).toHaveAttribute(
      "href",
      "/my-tickets",
    );
  });
});
