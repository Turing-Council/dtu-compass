// Pure helpers for grade charts. No framework imports, so node:test can load this file directly.

/** The Danish 7-step scale, best to worst. 00 and -3 are failing grades. */
export const GRADE_STEPS = ["12", "10", "7", "4", "02", "00", "-3"] as const;
export type Grade = (typeof GRADE_STEPS)[number];

/** Whole-number percentages that sum to exactly 100 (largest-remainder method). All zero → all 0. */
export function percentShares(counts: readonly number[]): number[] {
  const total = counts.reduce((s, n) => s + n, 0);
  if (total === 0) return counts.map(() => 0);
  const raw = counts.map((n) => (n / total) * 100);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((s, n) => s + n, 0);
  const order = raw.map((r, i) => [r - floors[i], i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left-- <= 0) break;
    floors[i] += 1;
  }
  return floors;
}

/** Label for a share: "<1%" when there are students but the rounded share is 0. */
export function shareLabel(count: number, percent: number): string {
  return count > 0 && percent === 0 ? "<1%" : `${percent}%`;
}

/** "1 response", "2 responses". */
export function plural(n: number, one: string, other: string, tag = "en"): string {
  return `${n.toLocaleString(tag)} ${n === 1 ? one : other}`;
}
