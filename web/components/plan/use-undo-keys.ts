"use client";

import { useEffect, useEffectEvent } from "react";

/** A window, a panel or a sheet that is open; the message at the bottom has the role too, in its own region. */
const windowOpen = () => [...document.querySelectorAll("[role=dialog]:not([data-closed]), [role=alertdialog]:not([data-closed])")].some((x) => !x.closest("[role=region]"));

/** Cmd or Ctrl Z undoes, with Shift redoes (PLAN-10), except while typing in a field or behind an open window. */
export function useUndoKeys(undo: () => void, redo: () => void) {
  const step = useEffectEvent((back: boolean) => (back ? undo() : redo()));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]")) return;
      if (windowOpen()) return;
      e.preventDefault();
      step(!e.shiftKey);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
}
