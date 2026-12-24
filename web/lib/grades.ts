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

/** Shares of everyone who signed up: the first (passed) is rounded as the pass rate is, so the two never differ; the rest fill up to 100. */
export function passShares([passed, ...rest]: readonly number[]): number[] {
  const others = rest.reduce((s, n) => s + n, 0);
  if (passed + others === 0) return [0, ...rest.map(() => 0)];
  const first = Math.round((passed / (passed + others)) * 100);
  if (others === 0) return [first, ...rest.map(() => 0)];
  const raw = rest.map((n) => (n / others) * (100 - first));
  const out = raw.map(Math.floor);
  const order = raw.map((x, i) => [x - out[i], i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let left = 100 - first - out.reduce((s, n) => s + n, 0), k = 0; left > 0; left--, k++) out[order[k][1]] += 1;
  return [first, ...out];
}

/** Label for a share: "<1%" when there are students but the rounded share is 0. */
export function shareLabel(count: number, percent: number): string {
  return count > 0 && percent === 0 ? "<1%" : `${percent}%`;
}

/** "1 response", "2 responses". */
export function plural(n: number, one: string, other: string, tag = "en"): string {
  return `${n.toLocaleString(tag)} ${n === 1 ? one : other}`;
}

/** The same steps as a chart shows them: worst to best, so failed is on the left. */
export const GRADE_ORDER = [...GRADE_STEPS].reverse() as Grade[];
/** Students per grade. A grade that is not in it counts as 0. */
export type GradeCounts = Partial<Record<Grade, number>>;

export const isFail = (g: Grade): boolean => g === "00" || g === "-3";
/** "-3" with a real minus sign, for people. */
export const gradeText = (g: Grade): string => g.replace("-", "−");
/** How many students got a grade from −3 to 12 (not pass/fail results, not no-shows). */
export const gradeTotal = (counts: GradeCounts): number => GRADE_ORDER.reduce((sum, g) => sum + (counts[g] ?? 0), 0);

/** The grades of several terms together; null when none of them has any. */
export function sumGrades(terms: readonly (GradeCounts | null | undefined)[]): GradeCounts | null {
  const sum = Object.fromEntries(GRADE_ORDER.map((g) => [g, terms.reduce((n, t) => n + (t?.[g] ?? 0), 0)])) as Record<Grade, number>;
  return gradeTotal(sum) > 0 ? sum : null;
}

/** Bar heights in percent, worst grade first: the highest is 100, nobody is 0, and few are at least `min`, so they show. */
export function barHeights(counts: GradeCounts, min = 3): number[] {
  const n = GRADE_ORDER.map((g) => counts[g] ?? 0);
  const top = Math.max(...n);
  return n.map((x) => (x === 0 ? 0 : Math.max((x / top) * 100, min)));
}

/** What can be said about the grades of a course. Every part asks this one function, so they all say the same. */
export type GradeView = "shown" | "pass_fail" | "few" | "hidden" | "none";

/** `students`: everyone with a result. `minStudents`: below it a share says nothing (`thresholds.minShareN`). */
export function gradeView(g: { state: "ok" | "hidden" | "no_data"; students: number | null; avg_grade: number | null; pass_pct: number | null }, minStudents: number): GradeView {
  if (g.state === "hidden") return "hidden";
  if (g.state === "no_data" || (g.avg_grade == null && g.pass_pct == null)) return "none";
  if (g.students != null && g.students < minStudents) return "few";
  return g.avg_grade == null ? "pass_fail" : "shown";
}
