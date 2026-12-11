"use client";

import dynamic from "next/dynamic";

/**
 * Explore's client code (live intent box, filters without a page load, + Plan, the compare tray, the personal rows) is
 * one chunk fetched after the page arrives, so the route's first-load JS doesn't grow (PERF-03). Without it the page is
 * a plain GET form with links, and every control still works.
 */
export const ExploreIsland = dynamic(() => import("./explore-island-body"), { ssr: false });
export const PersonalRowsIsland = dynamic(() => import("./explore-island-body").then((m) => m.PersonalRowsIsland), { ssr: false });
