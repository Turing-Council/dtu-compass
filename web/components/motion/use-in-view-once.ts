"use client";

import { type RefObject, useLayoutEffect, useRef, useState } from "react";

/** idle: shown as rendered (no animation); pending: waiting below the fold, hidden for its reveal; in: revealing. */
export type RevealState = "idle" | "pending" | "in";

// Keys that have been revealed (or were on screen at first paint) in this page session: they never animate again,
// not on re-render, remount or soft navigation back.
const seen = new Set<string>();

/**
 * Reveal once on first view (T5, guidelines §4.5): returns a ref and a state to put on the element as `data-reveal`
 * (app/motion.css wipes `[data-reveal="in"]` in; add `data-reveal-dir="up"` for bars). Content is visible by default
 * (server HTML, no JS, LCP): only an element that mounts below the fold is hidden ("pending") until it scrolls in.
 * Anything on screen (or above it) when it mounts stays as it is, so first-paint content is never wiped. Reduced motion: never hides.
 * `key` names the thing (e.g. `grades:02450`); null opts out.
 */
export function useInViewOnce<T extends Element>(key: string | null): [RefObject<T | null>, RevealState] {
  const ref = useRef<T>(null);
  const [state, setState] = useState<RevealState>("idle");
  useLayoutEffect(() => {
    const el = ref.current;
    const r = el?.getBoundingClientRect();
    const skip =
      !el || !r || key === null || seen.has(key) || r.top < innerHeight || typeof IntersectionObserver === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    // In a layout effect, before paint: a key already seen (or on screen now) shows at once, the hidden state never flashes.
    setState(skip ? "idle" : "pending");
    if (skip || key === null) {
      if (key !== null && el) seen.add(key);
      return;
    }
    const show = (to: RevealState) => {
      seen.add(key);
      setState(to);
      ios.forEach((io) => io.disconnect());
    };
    const reveal = (entries: IntersectionObserverEntry[]) => entries.some((e) => e.isIntersecting) && show("in");
    const ios = [
      // Any pixel 15 % above the bottom edge: works for elements taller than the viewport too.
      new IntersectionObserver(reveal, { threshold: 0, rootMargin: "0px 0px -15% 0px" }),
      // Fully in view: the end of the page (the footer strip) can never cross that line.
      new IntersectionObserver(reveal, { threshold: 1 }),
      // Jumped past it (an anchor link, a long scroll in one frame): above the viewport, never seen. Show it, unanimated.
      new IntersectionObserver((es) => es.some((e) => e.isIntersecting && e.boundingClientRect.bottom <= 0) && show("idle"), {
        rootMargin: "100000px 0px 0px 0px",
      }),
    ];
    ios.forEach((io) => io.observe(el));
    return () => ios.forEach((io) => io.disconnect());
  }, [key]);
  return [ref, state];
}

/** For tests and the styleguide: forget what has been revealed. */
export const resetSeen = () => seen.clear();
