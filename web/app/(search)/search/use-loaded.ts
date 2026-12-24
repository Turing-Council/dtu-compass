"use client";

import { useState } from "react";

/** A part of the page that is loaded by the first press on its button (PERF-03): null until then, and then it opens itself. */
export function useLoaded<T>(load: () => Promise<T>): [T | null, () => void] {
  const [part, setPart] = useState<{ it: T } | null>(null);
  return [part && part.it, () => void load().then((it) => setPart({ it }), () => {})];
}
