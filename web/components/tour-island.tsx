"use client";

import dynamic from "next/dynamic";

/**
 * The guided tour (I-6), on every page with the footer. Its code is a chunk of its own, loaded after the page, so no
 * route's first-load JS grows (PERF-03); the spotlight itself loads only when the tour runs (tour-welcome.tsx).
 */
export const TourIsland = dynamic(() => import("./tour-welcome"), { ssr: false });
