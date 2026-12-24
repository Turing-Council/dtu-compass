"use client";

import dynamic from "next/dynamic";

/**
 * "Ask about this course" in the card of facts: opens the assistant the page already mounts (AssistantIsland). Like that
 * island it loads after the page and shows only for a signed-in student with the assistant on, so the cached HTML is
 * the same for every viewer.
 */
export const AskIsland = dynamic(() => import("./ask-island-body").catch(() => ({ default: () => null })), { ssr: false });
