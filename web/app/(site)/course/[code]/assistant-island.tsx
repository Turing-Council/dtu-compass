"use client";

import dynamic from "next/dynamic";

/**
 * The assistant (AGT-06) on the CDN-cached course page, with the course as its page context. Like the plan island it
 * loads after the page arrives, as its own chunk outside the route's first-load JS, and shows only for a signed-in
 * student when the api has the assistant on (components/assistant-launcher.tsx), so the cached HTML is the same for all.
 */
export const AssistantIsland = dynamic(() => import("@/components/assistant-launcher").then((m) => m.AssistantLauncher).catch(() => () => null), { ssr: false });
