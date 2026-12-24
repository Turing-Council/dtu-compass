// "Add to plan" on a course page (CRS-03): the semesters to choose from and what each would mean for the plan. A hint
// before you add; the planner's own check (validate_plan) has the last word. Pure: no framework, no clock.
import { HALVES } from "./format.ts";
import { comingTerms, current, isMain, type Item, type LocalPlan, newItemId, ordinal, period, type Plan, type Store, undo } from "./plan.ts";
import { type Info, itemTerms, semesterEcts, summary } from "./plan-view.ts";
import { clashIn } from "./plan-week.ts";

/** `fits`/`over`: the semester's ECTS with the course in it. `adds`: the plan gets one semester longer. `clash`: `at` is a slot's time, or null for a 3-week period. */
export type Effect = { kind: "fits" | "over"; ects: number; goal: number } | { kind: "adds" } | { kind: "clash"; code: string; at: string | null };
export type Choice = { term: string; effect: Effect | null };

const MOST = 4; // how many choices: the planner can move a course to any term

/** The next terms the course runs in, never before the plan starts. When DTU does not say: the next autumns and springs. */
export function termsToChoose(periods: readonly string[], now: Date, planStart?: string): string[] {
  return comingTerms(now, planStart)
    .filter((t) => (periods.length ? periods.includes(period(t)) : isMain(t)))
    .slice(0, MOST);
}

/** Autumn and spring, when the course does not run then: to say why they are not among the choices. */
export const notOfferedIn = (periods: readonly string[]): string[] => (periods.length ? ["autumn", "spring"].filter((p) => !periods.includes(p)) : []);

/** What happens to the plan with `code` in `term`. Null when we know neither its ECTS nor its times. */
export function effectOf(local: LocalPlan, code: string, term: string, info: Info, days: readonly string[]): Effect | null {
  const plan = current(local);
  const item: Item = { item_id: newItemId(plan), code, start_term: term, status: "planned" };
  const after: Plan = { ...plan, items: [...plan.items, item] };
  for (const t of itemTerms(item, info)) {
    const clash = clashIn(after, info, code, t);
    if (clash) return { kind: "clash", code: clash.other, at: clash.at && timeOf(clash.at, days) };
  }
  const before = summary(plan, local, info, null);
  if (ordinal(term) > Math.max(...before.terms.map(ordinal))) return { kind: "adds" };
  if (info[code]?.ects == null) return null;
  const ects = semesterEcts(summary(after, { ...local, versions: [{ plan: after, label: "", at: 0 }], cursor: 0 }, info, null).ects, term);
  return { kind: ects > plan.ects_target ? "over" : "fits", ects, goal: plan.ects_target };
}

/** "1-0" (Tuesday morning) as "Tue 8–12". */
function timeOf(key: string, days: readonly string[]): string {
  const [day, half] = key.split("-").map(Number);
  return `${days[day]} ${half === 2 ? "18–22" : HALVES[half]}`;
}

/**
 * The store with the last change to `planId` taken back, or null when it was changed again since (then Undo would undo
 * that). `before`: the plan that was open before the change opened this one; it is opened again.
 */
export function takeBack(store: Store, planId: string, at: number, before?: string | null): Store | null {
  const local = store.plans.find((p) => p.id === planId);
  if (!local || local.cursor === 0 || local.versions[local.cursor].at !== at) return null;
  const back = before !== undefined && store.active === planId && (before === null || store.plans.some((p) => p.id === before));
  return { ...store, active: back ? before : store.active, plans: store.plans.map((p) => (p.id === planId ? undo(p) : p)) };
}
