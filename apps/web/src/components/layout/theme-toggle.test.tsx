import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeToggle } from "./theme-toggle";
import { THEME_STORAGE_KEY, themeScript } from "./theme";

const html = document.documentElement;
function systemPrefersDark(dark: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: dark,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
}
const runHeadScript = () => new Function(themeScript)();

beforeEach(() => {
  localStorage.clear();
  html.dataset.theme = "light";
});
afterEach(() => {
  // jsdom has no matchMedia of its own.
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("theme switch", () => {
  it("switches theme, remembers the choice, and updates its label", async () => {
    render(<ThemeToggle />);
    await userEvent.click(
      screen.getByRole("button", { name: "Switch to dark mode" }),
    );
    expect(html.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    await userEvent.click(
      await screen.findByRole("button", { name: "Switch to light mode" }),
    );
    expect(html.dataset.theme).toBe("light");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });
});

describe("theme head script", () => {
  it("follows the system setting when nothing is saved", () => {
    systemPrefersDark(true);
    runHeadScript();
    expect(html.dataset.theme).toBe("dark");
    systemPrefersDark(false);
    runHeadScript();
    expect(html.dataset.theme).toBe("light");
  });

  it("prefers the saved choice over the system setting", () => {
    systemPrefersDark(true);
    localStorage.setItem(THEME_STORAGE_KEY, "light");
    runHeadScript();
    expect(html.dataset.theme).toBe("light");
    systemPrefersDark(false);
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    runHeadScript();
    expect(html.dataset.theme).toBe("dark");
  });
});
