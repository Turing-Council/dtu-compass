// The colour theme (UX-03): light unless the student chose another one, kept under `theme` in this browser. The head script
// (theme-script.ts) applies it before first paint and keeps the browser's own bar in the same colour.
import { THEME_KEY as KEY } from "./theme-script";

export type Theme = "system" | "light" | "dark";
export const THEMES: Theme[] = ["system", "light", "dark"];
export const DEFAULT_THEME: Theme = "light";

export function readTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "system" || t === "dark" ? t : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** `html[data-theme]` names a theme other than the default (globals.css). */
export function showTheme(theme: Theme) {
  if (theme === DEFAULT_THEME) document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", theme);
}

/** Another tab changed the theme: apply it here too, then tell the menu. */
export function subscribeTheme(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) showTheme(readTheme());
    onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("themechange", onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("themechange", onChange);
  };
}

export function chooseTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme); // the default too: it was chosen, so it stays if the default ever changes
  } catch {
    // Storage blocked: the choice still applies to this page view.
  }
  showTheme(theme);
  window.dispatchEvent(new Event("themechange"));
}
