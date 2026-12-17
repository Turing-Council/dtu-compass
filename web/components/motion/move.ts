"use client";

import { addTransitionType, startTransition } from "react";
import { MOVE } from "./view-transition";

/**
 * Run a state change as a `move` view transition: every <MoveTransition> whose element changed place glides there.
 * The update must be a plain state change (no `await` inside). Without View Transitions support it just updates.
 */
export function startMove(update: () => void) {
  startTransition(() => {
    addTransitionType(MOVE);
    update();
  });
}
