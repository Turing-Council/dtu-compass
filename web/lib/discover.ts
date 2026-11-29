// /discover helpers. Pure functions (no framework imports), tested in tests/discover.test.mjs.

export const MAX_BASKET = 20; // REC-08
const CODE = /^[A-Za-z0-9]{1,10}$/;

/** A basket from the browser (server-action input, untrusted): known-shaped codes, upper case, unique, at most 20. */
export function cleanBasket(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const codes = input.filter((c): c is string => typeof c === "string" && CODE.test(c)).map((c) => c.toUpperCase());
  return [...new Set(codes)].slice(0, MAX_BASKET);
}

/** Form entries from the browser (untrusted) as a `searchParams`-like record of string arrays. */
export function cleanEntries(input: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!Array.isArray(input)) return out;
  for (const e of input.slice(0, 300)) {
    if (!Array.isArray(e) || typeof e[0] !== "string" || typeof e[1] !== "string") continue;
    (out[e[0].slice(0, 20)] ??= []).push(e[1].slice(0, 2000));
  }
  return out;
}

/**
 * A relative match label (0 = very close, 1 = close, 2 = related) from the score against the best score of the
 * result list. Raw cosines aren't shown: their range depends on the embedding model (ADR-004).
 */
export function matchBand(score: number, top: number): 0 | 1 | 2 {
  if (!(top > 0) || !(score > 0)) return 2;
  const r = score / top;
  return r >= 0.97 ? 0 : r >= 0.92 ? 1 : 2;
}

type Contribution = { source: "course" | "text"; code: string | null; contribution: number };

/** The inputs that pulled a result up, largest first, each with its whole-percent share of the score. */
export function reasons<T extends Contribution>(breakdown: T[], score: number, max = 3): (T & { pct: number })[] {
  const positive = breakdown.filter((b) => b.contribution > 0);
  const total = positive.reduce((s, b) => s + b.contribution, 0) || score;
  return positive
    .sort((a, b) => b.contribution - a.contribution)
    .slice(0, max)
    .map((b) => ({ ...b, pct: Math.round((100 * b.contribution) / total) }));
}
