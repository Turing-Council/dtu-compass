// Recommendation helpers for Explore (formerly /discover). Pure functions (no framework imports), tested in tests/discover.test.mjs.

export const MAX_BASKET = 20; // REC-08
const CODE = /^[A-Za-z0-9]{1,10}$/;

/** A basket from the browser (server-action input, untrusted): known-shaped codes, upper case, unique, at most 20. */
export function cleanBasket(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const codes = input.filter((c): c is string => typeof c === "string" && CODE.test(c)).map((c) => c.toUpperCase());
  return [...new Set(codes)].slice(0, MAX_BASKET);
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

/**
 * "Most like 02456": the course of the list a result is nearest to, when that says something: with one course on the list
 * it is always that one, and when two are as near the word would be a guess. Free text does not count.
 */
export const CLEARLY_NEARER = 0.01;
export function mostLike(breakdown: readonly { source: "course" | "text"; code: string | null; similarity: number }[]): string | null {
  const [first, second] = breakdown.filter((b) => b.source === "course" && b.code).sort((a, b) => b.similarity - a.similarity);
  // Rounded, or 0.88 − 0.87 would be a little less than 0.01.
  return second && Number((first.similarity - second.similarity).toFixed(6)) >= CLEARLY_NEARER ? first.code : null;
}

/** How many of `codes` to take so that `shown` of them are left without the hidden ones (all of them when there are not enough). */
export function takeFor(codes: readonly string[], hidden: readonly string[], shown: number): number {
  let left = shown;
  for (let i = 0; i < codes.length; i++) if (!hidden.includes(codes[i]) && --left === 0) return i + 1;
  return codes.length;
}
