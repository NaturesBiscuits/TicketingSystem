/**
 * Light/dark theme. The resolved theme lives on <html data-theme>, which the
 * CSS tokens key off (app/tokens.css). A saved choice wins; with none saved
 * the site follows the system setting, live.
 *
 * Kept free of "use client" so the root layout (a Server Component) can
 * inline `themeScript` as a plain string.
 */
export type Theme = "light" | "dark";
export const THEME_STORAGE_KEY = "ticketing-theme";

/**
 * Runs in <head> before the first paint, so a dark-mode visitor never sees a
 * light flash. Mirrors resolveTheme() below; storage can throw (private mode,
 * blocked site data), so it falls back to the system setting.
 */
export const themeScript = `(function(){try{var t=null;try{t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)})}catch(e){}var d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.setAttribute("data-theme",d?"dark":"light")}catch(e){}})()`;

export function savedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

export function systemTheme(): Theme {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

/** The visitor picked a theme: apply it and remember it. */
export function chooseTheme(theme: Theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Not saved (private mode or blocked storage): still applies for now.
  }
}
