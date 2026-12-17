// Hold to confirm (docs/design/ui-craft-guidelines.md §2.3): the state machine behind components/motion/hold-button.tsx.
// Pure, so node:test covers every path, including the one for assistive tech (a click with no press before it).

export type HoldPhase = "idle" | "holding" | "draining" | "armed" | "done";
export type HoldEvent =
  /** pointerdown (primary button) or the first keydown of Enter/Space (repeats are dropped by the component). */
  | { type: "press" }
  /** pointerup or keyup before the fill completed. */
  | { type: "release" }
  /** pointercancel, pointerleave, scroll, blur or becoming disabled: the hold is abandoned. */
  | { type: "cancel" }
  /** The fill reached 100 %. */
  | { type: "complete" }
  /** The drain animation finished. */
  | { type: "drained" }
  /**
   * A click. `engaged` = it ends a press this button already saw (pointer or key): ignore it. Otherwise it is a click
   * with no press before it (a screen reader's synthetic click, voice control): the first one arms, the second confirms.
   * `armed` = the press this click ends started from armed: screen readers fake pointerdown/up before their click, which
   * takes the button from armed to holding to draining, so the second click must still confirm.
   */
  | { type: "click"; engaged: boolean; armed?: boolean }
  /** The armed state timed out or focus left. */
  | { type: "disarm" }
  /** After the success has been shown. */
  | { type: "reset" };

export function holdReducer(phase: HoldPhase, e: HoldEvent): HoldPhase {
  switch (e.type) {
    case "press":
      return phase === "idle" || phase === "draining" || phase === "armed" ? "holding" : phase;
    case "release":
      return phase === "holding" ? "draining" : phase;
    case "cancel":
      return phase === "holding" ? "draining" : phase === "armed" ? "idle" : phase;
    case "complete":
      return phase === "holding" ? "done" : phase;
    case "drained":
      return phase === "draining" ? "idle" : phase;
    case "click":
      if (e.engaged) return phase;
      if (phase === "armed" || (e.armed && (phase === "draining" || phase === "idle"))) return "done";
      return phase === "idle" || phase === "draining" ? "armed" : phase;
    case "disarm":
      return phase === "armed" ? "idle" : phase;
    case "reset":
      return phase === "done" ? "idle" : phase;
  }
}

/** What to announce on a phase change (aria-live): start, cancel, armed and done only, never progress ticks. */
export function holdAnnouncement(from: HoldPhase, to: HoldPhase): "start" | "cancel" | "armed" | "done" | null {
  if (from === to) return null;
  if (to === "holding") return "start";
  if (from === "holding" && to === "draining") return "cancel";
  if (to === "armed") return "armed";
  if (to === "done") return "done";
  return null;
}
