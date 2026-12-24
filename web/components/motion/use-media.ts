"use client";

import { useSyncExternalStore } from "react";

export const REDUCED = "(prefers-reduced-motion: reduce)";
export const FINE_HOVER = "(hover: hover) and (pointer: fine)";

/** A media query as live state (follows changes). False on the server and during hydration. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}

/** For imperative motion (rAF, WAAPI): `motion`'s MotionConfig and the CSS media rule don't reach it. */
export const useReducedMotion = () => useMedia(REDUCED);

/** From 1024 px menus and windows float; below that they are sheets from the bottom. */
export const WIDE = "(width >= 64rem)";
