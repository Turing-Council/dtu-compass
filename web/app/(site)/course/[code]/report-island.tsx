"use client";

import dynamic from "next/dynamic";

/**
 * FDB-01 "Report a data issue" on the CDN-cached course page. Like the plan island it loads after the page arrives, as
 * its own chunk outside the route's first-load JS, and it holds no per-viewer state, so the cached HTML stays the same
 * for everyone (02-architecture §4.6). The server function it calls is report-actions.ts.
 */
export const ReportIsland = dynamic(() => import("./report-island-body"), { ssr: false });
