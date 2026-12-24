// The week of a semester's main term (PLAN-04): which course sits in which DTU slot, Mon–Fri × morning, afternoon and
// evening, and what its 3-week periods hold. Pure: no framework.
import { alternatives, assignAlternatives, slotCell } from "./format.ts";
import { isMain, type Plan } from "./plan.ts";
import { type Info, itemTerms } from "./plan-view.ts";
import { intakeOf } from "./programme.ts";

/** The courses of the plan that run in `term`; a failed one takes no time. */
export const runIn = (plan: Plan, info: Info, term: string) => plan.items.filter((i) => i.status !== "failed" && itemTerms(i, info).includes(term));

/**
 * The first course that is at the same time as `code` in `term`, when the plan has them both. `at`: the place in the week, as
 * the key of `cells`; null in a 3-week period, where two courses always clash (as in validate_plan). A course with several
 * groups clashes only when no choice of groups leaves everything free.
 */
export function clashIn(plan: Plan, info: Info, code: string, term: string): { other: string; at: string | null } | null {
  if (!isMain(term)) {
    const other = runIn(plan, info, term).find((i) => i.code !== code);
    return other ? { other: other.code, at: null } : null;
  }
  const { cells } = weekGrid(plan, info, [term]);
  for (const at of [...cells.keys()].sort()) {
    const other = cells.get(at)!.includes(code) && cells.get(at)!.find((c) => c !== code);
    if (other) return { other, at };
  }
  return null;
}

/**
 * `cells` and `maybe` are keyed "day-half" (day 0 Monday; half 0 morning, 1 afternoon, 2 evening). A course with
 * alternative schedules takes the alternative of the assignment that leaves nothing overlapping (the plan checker's
 * search; when none exists, courses with one schedule first, then the first free one) in `cells`; its other
 * alternatives are in `maybe` (#96). `unknown`: courses with no published time. `short`: the 3-week periods' codes.
 */
export function weekGrid(plan: Plan, info: Info, group: string[]) {
  const main = group.find(isMain) ?? intakeOf(group[0]);
  const inMain = runIn(plan, info, main);
  const cells = new Map<string, string[]>();
  const maybe = new Map<string, string[]>();
  const unknown: string[] = [];
  const season = main.endsWith("spring") ? "F" : "E";
  const add = (to: Map<string, string[]>, key: string, code: string) => {
    const list = to.get(key) ?? [];
    if (!list.includes(code)) to.set(key, [...list, code]);
  };
  const courses: { code: string; alts: string[][] }[] = [];
  for (const i of inMain) {
    const c = info[i.code];
    const alts = alternatives(c?.slots ?? [], c?.schedule_groups, season).map((g) =>
      g.map((s) => slotCell(s)!).map((x) => `${x.day}-${x.half}`),
    );
    if (!alts.length) unknown.push(i.code);
    else if (!courses.some((x) => x.code === i.code)) courses.push({ code: i.code, alts });
  }
  const pick = assignAlternatives(courses.map((x) => x.alts));
  const used = new Set<string>();
  const chosen = courses.map(() => 0);
  if (pick) pick.forEach((n, k) => (chosen[k] = n));
  else {
    // No overlap-free assignment: it is a clash. Courses with one schedule first, then the first free alternative.
    const order = courses.map((_, k) => k).sort((a, b) => courses[a].alts.length - courses[b].alts.length || a - b);
    for (const k of order) {
      const free = courses[k].alts.findIndex((g) => g.every((key) => !used.has(key)));
      chosen[k] = Math.max(free, 0);
      courses[k].alts[chosen[k]].forEach((key) => used.add(key));
    }
  }
  courses.forEach(({ code, alts }, k) => {
    for (const key of alts[chosen[k]]) add(cells, key, code);
    if (alts.length > 1) for (const key of alts.flat()) if (!alts[chosen[k]].includes(key)) add(maybe, key, code);
  });
  const evening = [...cells.keys(), ...maybe.keys()].some((k) => k.endsWith("-2"));
  const halves = evening ? [0, 1, 2] : [0, 1];
  const short = group.filter((t) => !isMain(t)).map((t) => ({ term: t, codes: runIn(plan, info, t).map((i) => i.code) }));
  return { main, cells, maybe, unknown, halves, short };
}
