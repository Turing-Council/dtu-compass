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
 * Labels say where a course sits in this list, never how good the match is in absolute terms: raw cosines aren't
 * comparable across models (ADR-004). 0 = the top of the list, 1 = in the top TOP_FEW, 2 = in the first page.
 */
export const TOP_FEW = 5;
export function rankBand(rank: number): 0 | 1 | 2 {
  return rank <= 1 ? 0 : rank <= TOP_FEW ? 1 : 2;
}

/**
 * Below this best score the page says that nothing is a strong match. Uncalibrated: it is the multilingual-e5-small
 * figure from ADR-004 (the best course for every relevance query scored at least 0.86; nonsense tops out at 0.82).
 * all-MiniLM-L6-v2 would need about 0.45. Recalibrate on the §4.3 relevance set when the model changes.
 */
export const WEAK_TOP_SCORE = 0.86;
export const isWeak = (topScore: number) => topScore < WEAK_TOP_SCORE;

type Contribution = { source: "course" | "text"; code: string | null; contribution: number };

/**
 * The inputs that pulled a result up, largest first, each with its whole-percent share of the positive total, at
 * most `max` of them; `more` counts the rest, so the shown shares plus "+N more" account for the whole match.
 */
export function reasons<T extends Contribution>(breakdown: T[], score: number, max = 3): { top: (T & { pct: number })[]; more: number } {
  const positive = breakdown.filter((b) => b.contribution > 0);
  const total = positive.reduce((s, b) => s + b.contribution, 0) || score;
  const top = positive
    .sort((a, b) => b.contribution - a.contribution)
    .slice(0, max)
    .map((b) => ({ ...b, pct: Math.round((100 * b.contribution) / total) }));
  return { top, more: positive.length - top.length };
}
