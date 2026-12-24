// "Add courses" (PLAN-02, PLAN-04, PLAN-07): what a course would do to a semester's week, before it is added. The week is
// drawn as on the page (weekGrid); the real checks are validate_plan's and run once the courses are in the plan. Pure.
import type { CourseInfo } from "../app/(site)/plan/actions.ts";
import type { Change } from "./plan-changes.ts";
import { type S, termName, type Locale } from "./plan-text.ts";
import { type Info, itemTerms, offeredIn, semesterEcts, itemShares } from "./plan-view.ts";
import { weekGrid } from "./plan-week.ts";
import { type Cell } from "./plan-words.ts";
import { isMain, MAX_ITEMS, newItemId, ordinal, type Plan, semesterOf, type Status, termAt, type Thesis } from "./plan.ts";

/** A course that can be ticked. `missing`: one group of courses it builds on, none of which the plan has. */
export type Pick = CourseInfo & { missing?: string[] };

const cellsOf = (keys: Iterable<string>): Cell[] => [...keys].map((k) => ({ day: Number(k[0]), half: Number(k[2]) })).sort((a, b) => a.day - b.day || a.half - b.half);

/** The plan with these courses in `term`, as drawn before they are added. */
export function withPicked(plan: Plan, picked: readonly Pick[], term: string): Plan {
  return { ...plan, items: [...plan.items, ...picked.map((c) => ({ item_id: `pick-${c.code}`, code: c.code, start_term: term, status: "planned" as const }))] };
}
export const withInfo = (info: Info, picked: readonly Pick[]): Info => ({ ...Object.fromEntries(picked.map((c) => [c.code, c])), ...info });

/** The main term of `term`'s semester, whose week is drawn, or null when `term` is a 3-week period. */
const weekOf = (plan: Plan, info: Info, term: string) => (isMain(term) ? weekGrid(plan, info, [term]) : null);

/** The other courses of a 3-week period. */
const besides = (plan: Plan, info: Info, term: string, code: string) => plan.items.filter((i) => i.code !== code && i.status !== "failed" && itemTerms(i, info).includes(term)).map((i) => i.code);

/**
 * What one row says. `out`: it can't be ticked (it runs in other periods, or the plan has it already, in `term`).
 * `clash`: the course at the same time (`cell` null in a 3-week period). `builds`: what it builds on is not in the plan.
 * `fits`: the free time it takes. `none`: no time to compare.
 */
export type RowState =
  | { kind: "out"; why: "period"; periods: string[] }
  | { kind: "out"; why: "in-plan"; term: string }
  | { kind: "clash"; other: string; cell: Cell | null }
  | { kind: "builds"; on: string[] }
  | { kind: "fits"; cells: Cell[] }
  | { kind: "none" };

/** `picked`: the ticked courses, with or without this one. */
export function rowState(plan: Plan, info: Info, picked: readonly Pick[], c: Pick, term: string): RowState {
  const mine = plan.items.find((i) => i.code === c.code && i.status !== "failed" && itemTerms(i, info).includes(term)) ?? plan.items.find((i) => i.code === c.code && i.status !== "failed");
  if (mine) return { kind: "out", why: "in-plan", term: itemTerms(mine, info).includes(term) ? term : mine.start_term };
  if (!offeredIn(c, term)) return { kind: "out", why: "period", periods: c.periods };
  const all = [...picked.filter((p) => p.code !== c.code), c];
  const facts = withInfo(info, all);
  const next = withPicked(plan, all, term);
  const week = weekOf(next, facts, term);
  if (!week) {
    const [other] = besides(next, facts, term, c.code);
    if (other) return { kind: "clash", other, cell: null };
    return c.missing?.length ? { kind: "builds", on: c.missing } : { kind: "fits", cells: [] };
  }
  const own = cellsOf([...week.cells].filter(([, codes]) => codes.includes(c.code)).map(([k]) => k));
  for (const cell of own) {
    const other = week.cells.get(`${cell.day}-${cell.half}`)!.find((x) => x !== c.code);
    if (other) return { kind: "clash", other, cell };
  }
  if (c.missing?.length) return { kind: "builds", on: c.missing };
  return own.length ? { kind: "fits", cells: own } : { kind: "none" };
}

export type WeekCell = { codes: string[]; kind: "free" | "planned" | "add" | "clash" };

/**
 * The semester with the ticked courses in it. `at(day, half)`: one place of the week (null in a 3-week period). `twice`: the
 * first time taken twice by a ticked course. `free`: the times the ticked courses take. `clashes`: pairs of courses.
 */
export function weekSoFar(plan: Plan, info: Info, picked: readonly Pick[], term: string) {
  const facts = withInfo(info, picked);
  const next = withPicked(plan, picked, term);
  const codes = new Set(picked.map((c) => c.code));
  const week = weekOf(next, facts, term);
  const ects = new Map<string, number>();
  for (const i of next.items) for (const [t, n] of itemShares(i, facts)) ects.set(t, (ects.get(t) ?? 0) + n);
  const thesis = plan.thesis?.start_term === term ? plan.thesis.ects : 0;
  const pairs = new Set<string>();
  const taken = week ? [...week.cells] : [["", next.items.filter((i) => i.status !== "failed" && itemTerms(i, facts).includes(term)).map((i) => i.code)] as const];
  for (const [, all] of taken) for (const a of all) for (const b of all) if (a < b && (codes.has(a) || codes.has(b))) pairs.add(`${a} ${b}`);
  const mine = week ? [...week.cells].filter(([, all]) => all.some((c) => codes.has(c))) : [];
  return {
    ects: Math.round((semesterEcts(ects, term) + thesis) * 10) / 10,
    at: week && ((day: number, half: number): WeekCell => {
      const here = week.cells.get(`${day}-${half}`) ?? [];
      return { codes: here, kind: here.length > 1 ? "clash" : !here.length ? "free" : codes.has(here[0]) ? "add" : "planned" };
    }),
    evening: !!week && week.halves.length > 2,
    twice: cellsOf(mine.filter(([, all]) => all.length > 1).map(([k]) => k))[0] ?? null,
    free: cellsOf(mine.map(([k]) => k)),
    clashes: pairs.size,
  };
}

/** A course added to a semester that is over was taken, so it starts as passed. */
export const startStatus = (term: string, now: Date): Status => (semesterOf(term) < semesterOf(termAt(now)) ? "passed" : "planned");

/** The ticked courses as one change, which one Undo takes back. A course the plan has by now is left out. */
export function addCoursesChange(codes: string[], term: string, status: Status, locale: Locale): Change {
  return {
    edit: (p) => {
      let next = p;
      for (const code of codes) {
        if (next.items.length >= MAX_ITEMS || next.items.some((i) => i.code === code && i.status !== "failed")) continue;
        next = { ...next, items: [...next.items, { item_id: newItemId(next), code, start_term: term, status }] };
      }
      return next;
    },
    label: `+ ${codes.join(", ")} · ${termName(term, locale)}`,
  };
}

export const thesisChange = (s: S, thesis: Thesis): Change => ({ edit: (p) => ({ ...p, thesis }), label: s.didThesis });

/** Whether the thesis tab is there: an autumn or spring of a master's plan, or of one without a programme, that has no thesis yet. */
export const canAddThesis = (plan: Plan, term: string, msc: boolean) => isMain(term) && !plan.thesis && (msc || !plan.programme) && ordinal(term) >= ordinal(plan.start_term);

/** Saved courses: those that fit first, then those that don't, then those that can't be added. Within a group as saved. */
export function sortPicks<T>(rows: readonly T[], state: (row: T) => RowState): T[] {
  const rank = (r: T) => ({ fits: 0, none: 0, builds: 1, clash: 2, out: 3 })[state(r).kind];
  return rows.map((r, i) => [r, rank(r), i] as const).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([r]) => r);
}
