"use client";

import { useMemo, useSyncExternalStore } from "react";
import { current, KEY, parseStore } from "@/lib/plan";

// Which courses the open plan of this browser has ("✓ In plan"). A failed course does not count: it can be taken again.

const listeners = new Set<() => void>();

function subscribe(changed: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) changed();
  };
  listeners.add(changed);
  addEventListener("storage", onStorage);
  return () => {
    listeners.delete(changed);
    removeEventListener("storage", onStorage);
  };
}

/** Call after writing plans here: the storage event only reaches other tabs. */
export const plansChanged = () => listeners.forEach((f) => f());

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function usePlanCodes(): ReadonlySet<string> {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  return useMemo(() => {
    const { store } = parseStore(raw);
    const open = store.plans.find((p) => p.id === store.active);
    return new Set(open ? current(open).items.filter((i) => i.status !== "failed").map((i) => i.code) : []);
  }, [raw]);
}
