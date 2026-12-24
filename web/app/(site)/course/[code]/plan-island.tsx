"use client";

import dynamic from "next/dynamic";

/**
 * CRS-03 "Add to plan" and CRS-07 "✓ in your plan" on the CDN-cached course page. Plans live in this browser, so
 * all of it runs here, after the page arrives: the cached HTML is the same for every viewer (02-architecture §4.6),
 * and the island's code is its own chunk, outside the route's first-load JS.
 */
export const PlanIsland = dynamic(() => import("./plan-island-body"), { ssr: false, loading: PlanSkeleton });

/**
 * T10: a pill of the button's exact size (--control-lg, about "+ Add to plan" wide) while the chunk loads and plans are read,
 * in the server HTML too, so the hero never shows a blank gap; the real button fades in over it (handoff).
 */
export function PlanSkeleton() {
  return <div aria-hidden className="skeleton h-(--control-lg) w-40" />;
}
