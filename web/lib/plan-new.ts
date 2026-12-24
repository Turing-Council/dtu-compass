// New plans (ACC-01, I-5): from pasted text and the first visit's example. Pure: no framework, no
// clock (callers pass the start terms).
import type { CourseInfo } from "../app/(site)/plan/actions.ts";
import { addTerms, cleanPlan, mainTerms, ordinal, type Plan, type Status } from "./plan.ts";
import { START_OPTIONS } from "./programme.ts";

/** Starts the student can pick: the next autumn and spring terms from `first` (the coming term, `defaultStart`). */
export const startOptions = (first: string) => mainTerms(first, START_OPTIONS);

/** A studieplan paste's rows (parse_study_planner_text) as a new plan; a row without a term goes in `start`. */
export function pastedPlan(rows: { code: string; term: string | null; status: Status; grade: number | null }[], title: string, start: string): { plan: Plan; noTerm: boolean } | null {
  const terms = rows.map((i) => i.term).filter((t): t is string => !!t).sort((a, b) => ordinal(a) - ordinal(b));
  const items = rows.map((i, n) => ({ item_id: `i${n + 1}`, code: i.code, start_term: i.term ?? start, status: i.status, ...(i.grade != null ? { grade: i.grade } : {}) }));
  const plan = cleanPlan({ title, start_term: terms[0] ?? start, ects_target: 30, items });
  return plan && { plan, noTerm: rows.some((i) => !i.term) };
}

/** lib/example-plan.json: the plan and the course facts it needs, so it draws with no API call. */
export type Example = {
  plan: { programme: string; start_term: string; ects_target: number; items: { item_id: string; code: string; start_term: string }[] };
  courses: Record<string, { title_en: string; title_da: string; ects: number; slots: string[]; schedule_groups: string[][]; offered_periods: string[]; duration_weeks: number; span_periods: number }>;
};

/** The example moved by whole years so that it starts in `start`'s year. */
export function examplePlan(example: Example, title: string, start: string): Plan {
  const years = Number(start.slice(0, 4)) - Number(example.plan.start_term.slice(0, 4));
  return {
    title,
    programme: example.plan.programme,
    start_term: addTerms(example.plan.start_term, 6 * years),
    ects_target: example.plan.ects_target,
    items: example.plan.items.map((i) => ({ ...i, status: "planned" as const, start_term: addTerms(i.start_term, 6 * years) })),
  };
}

export const exampleInfo = (example: Example, locale: "en" | "da"): Record<string, CourseInfo> =>
  Object.fromEntries(
    Object.entries(example.courses).map(([code, c]) => [
      code,
      { code, title: locale === "da" ? c.title_da : c.title_en, ects: c.ects, slots: c.slots, schedule_groups: c.schedule_groups, periods: c.offered_periods, weeks: c.duration_weeks, span: c.span_periods },
    ]),
  );
