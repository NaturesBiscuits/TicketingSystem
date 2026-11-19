"use client";
import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  applyTheme,
  chooseTheme,
  currentTheme,
  savedTheme,
  systemTheme,
  type Theme,
} from "./theme";

// The theme is read from <html data-theme> (set before paint by the inline
// script), so the server renders a neutral placeholder and the client fills
// in the real icon without a hydration mismatch.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  // No saved choice: keep following the system setting while the page is open.
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");
  const followSystem = () => {
    if (!savedTheme()) applyTheme(systemTheme());
  };
  media?.addEventListener("change", followSystem);
  return () => {
    observer.disconnect();
    media?.removeEventListener("change", followSystem);
  };
}
const serverSnapshot = (): Theme | null => null;

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, currentTheme, serverSnapshot);
  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <Button
      variant="ghost"
      size="icon"
      className="theme-toggle"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      disabled={theme === null}
      onClick={() => chooseTheme(next)}
    >
      {theme === null ? (
        <span className="theme-toggle-placeholder" aria-hidden="true" />
      ) : theme === "dark" ? (
        <Sun size={20} aria-hidden="true" />
      ) : (
        <Moon size={20} aria-hidden="true" />
      )}
    </Button>
  );
}
