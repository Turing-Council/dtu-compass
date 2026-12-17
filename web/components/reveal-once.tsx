"use client";

import { createElement, type HTMLAttributes, type ReactNode } from "react";
import { useInViewOnce } from "@/components/motion/use-in-view-once";

/**
 * useInViewOnce (T5) for server-rendered markup: renders `as` with the reveal state ("idle" | "pending" | "in") on
 * `attr`. With the default `data-reveal`, app/motion.css wipes it in (add `data-reveal-dir="up"` for bars); another
 * attribute lets the children animate themselves (e.g. `in-data-[draw=pending]:…`). Draws once per `k`, never for
 * content on screen when it mounts.
 */
export function RevealOnce({
  k,
  as = "div",
  attr = "data-reveal",
  children,
  ...rest
}: { k: string; as?: "div" | "section" | "ul"; attr?: `data-${string}`; children: ReactNode } & HTMLAttributes<HTMLElement> & { "data-reveal-dir"?: "up" }) {
  const [ref, state] = useInViewOnce<HTMLElement>(k);
  return createElement(as, { ...rest, ref, [attr]: state }, children);
}
