"use client";

import dynamic from "next/dynamic";
import type { AssistantProps } from "@/components/assistant-launcher";

/**
 * The assistant (AGT-06) on a page: its button loads after the page arrives, as a file of its own outside the route's first-load
 * JS, and shows only for a signed-in student when the api has the assistant on (assistant-launcher.tsx). So the page's HTML is
 * the same for everyone. When its file does not come there is no button, and the page stays.
 */
export const AssistantIsland = dynamic<AssistantProps>(
  () =>
    import("@/components/assistant-launcher").then(
      (m) => m.AssistantLauncher,
      () => () => null,
    ),
  { ssr: false },
);
