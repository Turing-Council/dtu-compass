"use client";

import { useMemo, useSyncExternalStore } from "react";
import { parseSaved, readSaved, subscribeSaved } from "@/lib/saved";

// Its own file: the header uses it on every page, and must not bring the bookmark's styling code along (PERF-03).
const read = () => readSaved(() => localStorage);
const onServer = () => null;

/** The saved codes in this browser, last saved first; follows every bookmark on the page and other tabs. Empty on the server. */
export function useSaved(): string[] {
  const raw = useSyncExternalStore(subscribeSaved, read, onServer);
  return useMemo(() => parseSaved(raw).codes, [raw]);
}
