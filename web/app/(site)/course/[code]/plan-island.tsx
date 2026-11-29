"use client";

import dynamic from "next/dynamic";

/**
 * CRS-03 "Add to plan" and CRS-07 "✓ in your plan" on the CDN-cached course page. Plans live in this browser, so
 * all of it runs here, after the page arrives: the cached HTML is the same for every viewer (02-architecture §4.6),
 * and the island's code is its own chunk, outside the route's first-load JS.
 */
export const PlanIsland = dynamic(() => import("./plan-island-body"), { ssr: false });
