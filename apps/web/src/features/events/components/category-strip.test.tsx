import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CategoryStrip } from "./category-strip";

describe("category strip (one style for home and events)", () => {
  it("links each numbered category to the events page", () => {
    render(<CategoryStrip eyebrow="YOUR KIND OF LIVE" />);
    const music = screen.getByRole("link", { name: /Music/ });
    expect(music).toHaveAttribute("href", "/events?category=Music");
    expect(music).toHaveTextContent("01");
    expect(screen.getByRole("link", { name: /Arts/ })).toHaveTextContent("05");
  });
  it("works as a filter with All events first and the choice pressed", () => {
    const onSelect = vi.fn();
    render(
      <CategoryStrip
        eyebrow="BROWSE BY CATEGORY"
        active="Comedy"
        onSelect={onSelect}
      />,
    );
    const all = screen.getByRole("button", { name: /All events/ });
    expect(all).toHaveTextContent("00");
    expect(all).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /Comedy/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: /Sports/ }));
    expect(onSelect).toHaveBeenCalledWith("Sports");
  });
});
