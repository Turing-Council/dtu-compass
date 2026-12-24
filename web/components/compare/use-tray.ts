"use client";

import { useMemo, useSyncExternalStore } from "react";
import { readTray, TRAY_KEY } from "@/lib/compare";

// The courses chosen to compare, in this browser. Every part on the page follows a change, and so does another tab.

const listeners = new Set<() => void>();

function subscribe(changed: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === TRAY_KEY || e.key === null) changed();
  };
  listeners.add(changed);
  addEventListener("storage", onStorage);
  return () => {
    listeners.delete(changed);
    removeEventListener("storage", onStorage);
  };
}

export function storedTray(): string | null {
  try {
    return localStorage.getItem(TRAY_KEY);
  } catch {
    return null; // storage blocked: an empty tray
  }
}

/** False when the browser did not keep it. */
export function writeTray(codes: readonly string[]): boolean {
  try {
    localStorage.setItem(TRAY_KEY, JSON.stringify(codes));
  } catch {
    return false;
  }
  for (const f of listeners) f();
  return true;
}

export function useTray(): string[] {
  const raw = useSyncExternalStore(subscribe, storedTray, () => null);
  return useMemo(() => readTray(raw), [raw]);
}
