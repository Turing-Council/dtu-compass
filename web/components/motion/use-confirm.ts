"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Holds a success state for `ms` (guidelines §2.1: ~1.5 s), then returns to idle. Calling `confirm()` again restarts it.
 * Spread `done` onto the host as `data-done={done ? "" : undefined}` with the `confirm-host` class.
 */
export function useConfirm(ms = 1500): [done: boolean, confirm: () => void] {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const confirm = useCallback(() => {
    clearTimeout(timer.current);
    // Off then on in two frames, so a repeat success replays the pulse (the attribute must be re-added).
    setDone(false);
    requestAnimationFrame(() => setDone(true));
    timer.current = setTimeout(() => setDone(false), ms);
  }, [ms]);
  return [done, confirm];
}
