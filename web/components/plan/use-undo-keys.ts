"use client";

import { useEffect } from "react";
import { type LocalPlan, redo, undo } from "@/lib/plan";

/** Cmd or Ctrl Z undoes, with Shift redoes (PLAN-10), except while typing in a field. `setActive` must be stable. */
export function useUndoKeys(setActive: (fn: (p: LocalPlan) => LocalPlan) => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      setActive(e.shiftKey ? redo : undo);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [setActive]);
}
