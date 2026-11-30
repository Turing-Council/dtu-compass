"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";

type Theme = "system" | "light" | "dark";
const KEY = "theme";
const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
const ICON = { system: MonitorIcon, light: SunIcon, dark: MoonIcon };
type Texts = { names: Record<Theme, string>; label: string; title: string };
const fill = (tpl: string, cur: string, next: string) => tpl.replace("{cur}", cur).replace("{next}", next);

/**
 * Inline script for <head>: applies a saved manual theme before first paint (no flash), and sends a visitor
 * who chose Danish (localStorage `locale`, set by the language switch) from an English URL to its /da twin.
 * No saved theme means "system": CSS follows prefers-color-scheme via `color-scheme: light dark`.
 * The server never varies a page by this preference, so CDN-cached HTML stays identical for everyone.
 * CSP (ADR-002): runs under the nonce on uncached pages and under 'unsafe-inline' on CDN-cached ones.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t);var p=location.pathname;if(localStorage.getItem("locale")==="da"&&!/^\\/da(\\/|$)/.test(p))location.replace("/da"+(p==="/"?"":p)+location.search+location.hash)}catch(e){}})()`;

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
export function ThemeToggle({ texts }: { texts: Texts }) {
  const theme = useSyncExternalStore(subscribe, read, () => "system" as Theme);
  // If hydration fails React re-renders the whole document, which drops the attribute the head script set; put it back.
  useLayoutEffect(() => setAttr(read()), []);
  const Icon = ICON[theme];
  const [cur, next] = [texts.names[theme], texts.names[NEXT[theme]]];
  return (
    <button
      type="button"
      // Ghost button look, written out: importing Button/cn here would ship ~30 KB of client JS.
      className="inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-md px-2.5 text-caption font-medium transition-[transform,background-color] duration-150 ease-out select-none hover:bg-accent active:scale-[0.97] sm:px-3 [&_svg]:size-4"
      onClick={() => apply(NEXT[theme])}
      aria-label={fill(texts.label, cur, next)}
      title={fill(texts.title, cur, next)}
    >
      <Icon aria-hidden />
      <span aria-hidden className="hidden sm:inline">
        {cur}
      </span>
    </button>
  );
}
