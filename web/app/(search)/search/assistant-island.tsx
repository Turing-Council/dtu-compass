"use client";

import dynamic from "next/dynamic";

/**
 * The assistant (AGT-06) on the search page, so the "Ask Compass AI" card has something to open. Loads after the page
 * arrives as its own chunk, and shows only for a signed-in student when the api has the assistant on
 * (components/assistant-launcher.tsx); everyone else's card links to the connect page instead.
 */
export const AssistantIsland = dynamic(() => import("@/components/assistant-launcher").then((m) => m.AssistantLauncher).catch(() => () => null), { ssr: false });
