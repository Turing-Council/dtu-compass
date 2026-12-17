"use client";

import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { IconSwap } from "@/components/motion/icon-swap";
import { THEME_KEY as KEY } from "@/components/theme-script";

type Theme = "system" | "light" | "dark";
const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
type Texts = { names: Record<Theme, string>; label: string; title: string };
const fill = (tpl: string, cur: string, next: string) => tpl.replace("{cur}", cur).replace("{next}", next);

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
  // The icons crossfade only after a click: the stored theme arriving after hydration just shows.
  const [clicked, setClicked] = useState(false);
  const [cur, next] = [texts.names[theme], texts.names[NEXT[theme]]];
  return (
    <button
      type="button"
      // Ghost button look, written out: importing Button/cn here would ship ~30 KB of client JS.
      className={`tactile-sm inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-md px-2.5 text-caption font-medium select-none hover:bg-accent max-lg:h-11 sm:px-3 [&_svg]:size-4 ${clicked ? "" : "[&_[data-icon]]:transition-none"}`}
      onClick={() => {
        setClicked(true);
        apply(NEXT[theme]);
      }}
      aria-label={fill(texts.label, cur, next)}
      title={fill(texts.title, cur, next)}
    >
      {/* Three icons in one place (T3): Monitor ↔ (Sun ↔ Moon), each change a scale-and-blur crossfade. */}
      <IconSwap on={theme !== "system"} from={<MonitorIcon />} to={<IconSwap on={theme === "dark"} from={<SunIcon />} to={<MoonIcon />} />} />
      <span aria-hidden className="hidden sm:inline">
        {cur}
      </span>
    </button>
  );
}
