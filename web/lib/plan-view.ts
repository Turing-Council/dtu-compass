// What the planner draws, worked out from a plan and its course facts (PLAN-02, PLAN-05, PLAN-06, PLAN-12): sums, term
// lists and one course's facts. No checks here: those are validate_plan's (OPS-02). Pure: no framework, no clock.
import type { Checked, CourseInfo, Issue } from "../app/(site)/plan/actions.ts";
import { clashesIn, problemsOf } from "./plan-checks.ts";
import { addTerms, isMain, type Item, type LocalPlan, ordinal, period, type Plan, semesterOf, spanTerms, timeline } from "./plan.ts";

/** Course facts by code (get_courses), as far as they have been fetched. */
export type Info = Record<string, CourseInfo>;

/** The terms an item occupies, from its own span or the course's (PLAN-12). */
export const itemTerms = (i: Item, info: Info) => spanTerms(i.start_term, i.span_periods ?? info[i.code]?.span ?? 1, info[i.code]?.weeks);

/** ECTS per occupied term, split by duration (13 weeks for autumn and spring, 3 for the short periods); failed: none. */
export function itemShares(i: Item, info: Info): Map<string, number> {
  const ects = info[i.code]?.ects;
  const terms = itemTerms(i, info);
  const out = new Map<string, number>();
  if (ects == null || i.status === "failed") return out;
  const weeks = terms.map((t) => (period(t) === "autumn" || period(t) === "spring" ? 13 : 3));
  const sum = weeks.reduce((a, b) => a + b, 0);
  terms.forEach((t, k) => out.set(t, (ects * weeks[k]) / sum));
  return out;
}

/**
 * The timeline's terms and ECTS per term: the check's numbers when we have them, otherwise our own sum from the cached
 * course details. `goal`: the per-semester target times the main terms shown (the header's dial).
 */
export function summary(plan: Plan, local: LocalPlan, info: Info, checked: Checked | null) {
  const terms = timeline(plan, plan.items.flatMap((i) => itemTerms(i, info)), local.until, local.summer);
  const ects = new Map<string, number>();
  if (checked) for (const r of checked.ects) ects.set(r.term, r.ects);
  else {
    for (const i of plan.items) for (const [t, n] of itemShares(i, info)) ects.set(t, (ects.get(t) ?? 0) + n);
    if (plan.thesis) ects.set(plan.thesis.start_term, (ects.get(plan.thesis.start_term) ?? 0) + plan.thesis.ects);
  }
  const total = [...ects.values()].reduce((a, b) => a + b, 0);
  const semesters = terms.filter(isMain).length;
  return { terms, ects, total, semesters, goal: plan.ects_target * semesters };
}

/** A plan shows at most this many semesters by hand ("Add a semester"); one that holds more shows them all. */
export const MAX_SEMESTERS = 8;

/** The ECTS of the plan's degree: from its rules, else from the kind of programme ("BSc in …", "bsc-…"). Null when the plan says neither. */
export function degreeTotal(plan: Pick<Plan, "programme">, rules: { total_ects: number } | null | undefined): number | null {
  if (rules) return rules.total_ects;
  const kind = /^(bsc|beng|msc)\b/i.exec(plan.programme ?? "")?.[1].toLowerCase();
  return kind === "bsc" ? 180 : kind === "beng" ? 210 : kind === "msc" ? 120 : null;
}

/**
 * The terms a plan's semesters show: all that hold something, `until` (a semester added by hand), and as many semesters
 * as the degree takes (`total` ECTS, 30 each). July and August only when a course is there.
 */
export function planTerms(plan: Plan, info: Info, { total, until }: { total?: number | null; until?: string | null } = {}): string[] {
  const first = isMain(plan.start_term) ? plan.start_term : addTerms(plan.start_term, period(plan.start_term) === "jan" ? -1 : -2);
  let last = addTerms(first, 1);
  for (let n = 1; n < Math.min((total ?? 0) / 30, MAX_SEMESTERS); n++) last = nextSemesterEnd(last);
  const used = plan.items.flatMap((i) => itemTerms(i, info));
  // The last semester is whole: with the three weeks after it.
  for (const t of [until, plan.thesis?.start_term, ...used]) if (t && ordinal(t) >= ordinal(last)) last = isMain(t) ? addTerms(t, 1) : t;
  return timeline(plan, [first, ...used], last, false);
}

/** First day of a term and the day its teaching is over, as [month, day], months from 0. The exams come after the 13 weeks. */
const DAYS_OF: Record<string, [[number, number], [number, number]]> = {
  autumn: [[8, 1], [11, 15]],
  jan: [[0, 1], [1, 1]],
  spring: [[1, 1], [4, 15]],
  jun: [[5, 1], [6, 1]],
  jul: [[6, 1], [7, 1]],
  aug: [[7, 1], [8, 1]],
};
const passed = (term: string, now: Date, which: 0 | 1) => now >= new Date(Number(term.slice(0, 4)), ...DAYS_OF[period(term)][which]);

/** Whether a term has begun: before that a course can only be planned. */
export const termStarted = (term: string, now: Date) => passed(term, now, 0);
/** Whether the teaching of a term is over: a course added there is one the student took. */
export const teachingOver = (term: string, now: Date) => passed(term, now, 1);

// --- semesters and terms ----------------------------------------------------------------------

/** The terms by semester, in order: autumn with January, spring with June to August. A semester's key is its first term. */
export const semesterGroups = (terms: string[]) => [...new Set(terms.map(semesterOf))].map((sem) => terms.filter((t) => semesterOf(t) === sem));

/** A semester's ECTS: all its terms together. `term`: any term of it. */
export const semesterEcts = (ects: Map<string, number>, term: string) => [...ects].filter(([t]) => semesterOf(t) === semesterOf(term)).reduce((a, [, n]) => a + n, 0);

/** The semesters that are over at `now` (a term): they start folded on phones. */
export const pastSemesters = (groups: string[][], now: string) => groups.filter((g) => ordinal(g.at(-1)!) < ordinal(now)).map((g) => g[0]);

/** The terms after the last one shown that a course can also be moved to. */
export const laterTerms = (last: string, summer?: boolean) => [1, 2, 3, 4, 5, 6].map((n) => addTerms(last, n)).filter((t) => !/(jul|aug)$/.test(t) || summer);

/** The 3-week period after the next main term: adding a semester shows its main term and its January or June. */
export function nextSemesterEnd(last: string): string {
  let t = addTerms(last, 1);
  while (!isMain(t)) t = addTerms(t, 1);
  return addTerms(t, 1);
}

/** "Move to…": the item's own term and the others, in time order. */
export const moveTargets = (start: string, terms: string[]) => [...new Set([start, ...terms])].sort((a, b) => ordinal(a) - ordinal(b));

/** The phone sheet's terms: the one before, the item's own and the next two in reach; the rest behind "More terms". */
export function sheetTerms(all: string[], start: string) {
  const here = Math.max(all.indexOf(start), 0);
  const lo = Math.max(0, here - 1);
  return { earlier: all.slice(0, lo), near: all.slice(lo, here + 3), later: all.slice(here + 3) };
}

// --- one course -------------------------------------------------------------------------------

/** Whether the course runs in `term`'s period; true when its periods aren't known. */
export const offeredIn = (c: CourseInfo | undefined, t: string) => !c?.periods.length || c.periods.includes(period(t));

/** The slots a course is taught in, in this term's season (autumn E…, spring F…); none in the 3-week periods. */
export function seasonSlots(c: CourseInfo | undefined, term: string): string[] {
  const season = period(term) === "autumn" ? "E" : period(term) === "spring" ? "F" : null;
  return season ? [...new Set(c?.slots.filter((x) => x[0] === season))] : [];
}

/**
 * One item as its part in `term` shows it. `part` is its place among `spanned` (0: the first part), `share` this term's
 * ECTS and `whole` all of them; `issues` the check's findings about it without the hints, `worst` their severity and
 * `clash` the one that is a clash, with its slot.
 */
export function cardFacts(item: Item, term: string, info: Info, issues: Issue[]) {
  const spanned = itemTerms(item, info);
  const shares = itemShares(item, info);
  const problems = problemsOf(issues);
  const clash = clashesIn(problems)[0];
  return {
    spanned,
    part: spanned.indexOf(term),
    share: shares.get(term),
    whole: [...shares.values()].reduce((a, b) => a + b, 0),
    slots: seasonSlots(info[item.code], term),
    issues: problems,
    clash: !!clash,
    clashSlot: clash?.slot ?? clash?.exam_slot,
    worst: problems.some((x) => x.severity === "error") ? ("error" as const) : problems.length ? ("warning" as const) : null,
  };
}
