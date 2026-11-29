"use client";

import { useSyncExternalStore } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";

type Theme = "system" | "light" | "dark";
const KEY = "theme";
const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
const ICON = { system: MonitorIcon, light: SunIcon, dark: MoonIcon };
const LABEL = { system: "System", light: "Light", dark: "Dark" };

/**
 * Inline script for <head>: applies a saved manual theme before first paint (no flash).
 * No saved choice means "system": CSS follows prefers-color-scheme via `color-scheme: light dark`.
 * CSP (ADR-002): runs under the nonce on uncached pages and under 'unsafe-inline' on CDN-cached ones.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

function read(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

function setAttr(theme: Theme) {
  if (theme === "system") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", theme);
}

function subscribe(onChange: () => void) {
  // Another tab changed the theme: apply it here too, then re-render the button.
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) setAttr(read());
    onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("themechange", onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("themechange", onChange);
  };
}

function apply(theme: Theme) {
  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Storage blocked: the choice still applies to this page view.
  }
  setAttr(theme);
  window.dispatchEvent(new Event("themechange"));
}

/**
 * Cycles the colour theme: system, light, dark (UX-03, default system). Shows the current theme as
 * text next to the icon from `sm` up; the accessible name says the current and the next theme.
 */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  const Icon = ICON[theme];
  return (
    <button
      type="button"
      // Ghost button look, written out: importing Button/cn here would ship ~30 KB of client JS.
      className="inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-md px-2.5 text-caption font-medium transition-[transform,background-color] duration-150 ease-out select-none hover:bg-accent active:scale-[0.97] sm:px-3 [&_svg]:size-4"
      onClick={() => apply(NEXT[theme])}
      aria-label={`Theme: ${LABEL[theme]}. Switch to ${LABEL[NEXT[theme]]}.`}
      title={`Theme: ${LABEL[theme]}. Click for ${LABEL[NEXT[theme]]}.`}
    >
      <Icon aria-hidden />
      <span aria-hidden className="hidden sm:inline">
        {LABEL[theme]}
      </span>
    </button>
  );
}
