"use client";

import { useMemo, useSyncExternalStore } from "react";
import { readCompareHere, readTray, subscribeCompare } from "@/lib/compare";

/** The courses picked to compare in this browser; follows every change on the page and in other tabs. */
export function useCompared(): string[] {
  const raw = useSyncExternalStore(subscribeCompare, readCompareHere, () => null);
  return useMemo(() => readTray(raw), [raw]);
}
