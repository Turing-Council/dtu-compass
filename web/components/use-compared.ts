"use client";

import { useMemo, useSyncExternalStore } from "react";
import { toast } from "@/components/toast";
import { readCompareHere, readTray, setCompareHere, subscribeCompare, toggleCompare } from "@/lib/compare";
import type { Dict } from "@/lib/i18n";

/** The courses picked to compare in this browser; follows every change on the page and in other tabs. */
export function useCompared(): string[] {
  const raw = useSyncExternalStore(subscribeCompare, readCompareHere, () => null);
  return useMemo(() => readTray(raw), [raw]);
}

type Refusals = Pick<Dict["compareBar"], "tooMany" | "notKept">;

/** Keeps the new list, or says that the browser did not. */
export function keepCompared(codes: readonly string[], s: Refusals): boolean {
  const kept = setCompareHere(codes);
  if (!kept) toast({ kind: "problem", text: s.notKept });
  return kept;
}

/** The one press that puts a course in the compare bar or takes it out. The new list, or null after saying why not. */
export function toggleCompared(code: string, s: Refusals): string[] | null {
  const { codes, full } = toggleCompare(readTray(readCompareHere()), code);
  if (full) {
    toast({ kind: "problem", text: s.tooMany });
    return null;
  }
  return keepCompared(codes, s) ? codes : null;
}
