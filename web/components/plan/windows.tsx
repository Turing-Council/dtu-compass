"use client";

import type { CategoryKind } from "@/lib/programme";

/** The tabs of "Add courses". */
export type AddTab = "search" | "saved" | "suggested" | "thesis";

/** The one window the planner can have open (use-planner.ts `openWindow`). `only`: one part of the degree. */
export type PlanWindow =
  | { kind: "create" }
  | { kind: "edit" }
  | { kind: "add"; term: string; tab?: AddTab; only?: CategoryKind }
  | { kind: "share" }
  | { kind: "calendar"; term?: string }
  | { kind: "history" }
  | { kind: "delete" }
  | { kind: "full"; then: "create" | "import" | "copy" }; // five plans already

/**
 * Draws the open window: it reads `usePlannerState().window` and wires the window's part, which itself knows nothing of
 * the planner. planner.tsx puts it beside the page, inside the provider. It draws nothing yet.
 * A `Window` of components/ui takes `finalFocus={windowFocus}`, so the focus goes where `openWindow` was told.
 */
export function PlanWindows() {
  return null;
}
