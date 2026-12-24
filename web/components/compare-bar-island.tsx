"use client";

import dynamic from "next/dynamic";

/** `<CompareBar>` in a file of its own, after the page (PERF-03). When it does not come, only the bar is missing. */
export const CompareBarIsland = dynamic(() => import("./compare-bar").then((m) => m.CompareBar).catch(() => () => null), { ssr: false });
