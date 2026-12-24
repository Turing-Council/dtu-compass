"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import type { Target } from "./use-board";

// What the DOM does when cards come, go and move (DESIGN.md § Motion, UX-01). WAAPI, not classes, because the plan check
// re-renders the board right after every edit and would strip an entry class mid-animation. Reduced motion keeps only
// the fade. `animate?.`: jsdom has no WAAPI. The hooks expect cards marked `data-card`, their first part's button
// `data-item`, terms `data-term` and the ring that flashes `data-ring`.
export const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A card that just arrived: fade and rise 8 px. */
export const enter = (el: HTMLElement | null) => el?.animate?.(still() ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ["translateY(8px) scale(0.98)", "none"] }, { duration: 200, easing: EASE });
/** A moved card: its lilac ring flashes once where it landed, so a mouse user sees where it went (focus shows only for keys). */
export const pulse = (el: Element | null | undefined) => el?.querySelector<HTMLElement>("[data-ring]")?.animate?.(still() ? { opacity: [1, 0] } : { opacity: [1, 0], transform: ["scale(1)", "scale(1.03)"] }, { duration: 300, easing: EASE });

/** Moves keyboard focus to an item's card (its first part) and scrolls it into view. */
export function focusItem(id: string) {
  const el = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(id)}"]`);
  el?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  el?.focus({ preventScroll: true });
}

/**
 * One card's refs (`card` the box, `button` what takes focus). It takes the focus aimed at it (`first`: only an item's
 * first part) and, when the board didn't have it at the last render (`isNew`), comes in with `enter`.
 */
export function useCardArrival({ id, first, claim, isNew }: { id: string; first: boolean; claim: (t: Target) => Target | null; isNew: (id: string) => boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const hit = first && claim({ item: id });
    if (!hit) return;
    // A Move glides the card in a view transition, but only on screen (React names only boundaries in the viewport).
    // Off screen, bring it in gently instead of letting focus() jump the page, and pulse the ring where it landed; the
    // pulse is also the fallback without View Transitions, under reduced motion, and for moves that don't glide (Apply fix).
    const r = card.current?.getBoundingClientRect();
    const seen = !!r && r.top >= 0 && r.bottom <= innerHeight;
    button.current?.focus({ preventScroll: true });
    if (!seen) card.current?.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" });
    if (!hit.glide || !seen || still() || typeof document.startViewTransition !== "function") pulse(card.current);
  });
  // Decided once, at mount, before the board records this render's ids.
  useLayoutEffect(() => {
    if (isNew(id)) enter(card.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { card, button };
}

/** A term's heading takes the focus aimed at the term (after its card was removed). */
export function useTermFocus(term: string, claim: (t: Target) => Target | null) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (claim({ term })) heading.current?.focus();
  });
  return heading;
}

/** Where focus goes when the phone sheet closes: the moved card, or the term a card left. `true`: where it came from. */
export function sheetFocus(t: Target | null, mainTerm: boolean): HTMLElement | true {
  if (!t) return true;
  if (t.item) {
    const el = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(t.item)}"]`);
    // The sheet's scroll lock restores the old scroll position as it closes: bring the moved card into view after it.
    if (el)
      setTimeout(() => {
        el.scrollIntoView({ block: "center" });
        pulse(el.closest("li"));
      }, 200);
    return el ?? true;
  }
  const term = document.querySelector<HTMLElement>(`[data-term="${CSS.escape(t.term ?? "")}"]`);
  return (mainTerm ? term?.closest("section")?.querySelector<HTMLElement>("h2 > button") : term?.querySelector<HTMLElement>("h3")) ?? true;
}
