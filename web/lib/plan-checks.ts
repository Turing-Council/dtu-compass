// validate_plan's answer as the planner shows it (PLAN-05): which findings belong to what. Nothing is checked here
// (OPS-02). Pure: no framework.
import type { Checked, CourseInfo, Issue } from "../app/(site)/plan/actions.ts";
import { cleanPlan, type LocalPlan, type Plan, semesterOf, stripGrades } from "./plan.ts";
import { degreeTotal } from "./plan-view.ts";
import type { Requirements } from "./programme.ts";

/** `key`: the plan (as posted) the result is for, so a result is never taken for another version's. `of`: the id of that plan. `at`: when it came, which can be before the plan opened. "invalid": the server does not take this plan. `again`: the server is asked once more after a failure; until it answers, `state` says what went wrong. */
export type Check = { result: Checked | null; state: "idle" | "busy" | "paused" | "offline" | "limited" | "invalid"; key?: string; at?: number; of?: string; again?: boolean };

/** The server could not say anything about the plan as it is now. What is still shown is from the last check. */
export const notNow = (check: Check) => check.state === "paused" || check.state === "offline" || check.state === "limited";

/** The check as the plan `id` may see it: every plan numbers its courses i1, i2, …, so another plan's findings would fit it. `opened`: what it starts from, if anything is kept. */
export const checkOf = (check: Check, id: string | undefined, opened?: Check | null): Check => (check.of === id ? check : (opened ?? { result: null, state: "busy", of: id }));

/** Why the server does not take a plan, as far as we know: the words for it. */
export const notAccepted = (plan: Pick<Plan, "programme" | "thesis">) => (plan.thesis && (degreeTotal(plan, null) ?? 0) > 120 ? "invalidThesis" : "invalidOther");

/** The clashes among the findings: all that a shared plan shows. */
export const clashesIn = (issues: Issue[]) => issues.filter((i) => i.code === "schedule_clash" || i.code === "exam_clash");

/** Whether one of these findings is about the semester that holds `term`. */
export const inSemester = (issues: Issue[], plan: Plan, term: string) =>
  issues.some((i) => {
    const t = i.term ?? plan.items.find((x) => x.item_id === i.item_id)?.start_term;
    return !!t && semesterOf(t) === semesterOf(term);
  });

/** "Fill this term": the suggestions that don't take the semester (`sum` ECTS now) more than 5 ECTS over the target. */
export const fillFits = (courses: CourseInfo[], sum: number, target: number) => courses.filter((c) => c.ects == null || sum + c.ects <= target + 5);

/** The degree rules of a plan with its progress: null when we have none for its programme, undefined while no check has answered for it. */
export const rulesOf = (checked: Checked | null | undefined, plan: Pick<Plan, "programme"> | null): Requirements | null | undefined =>
  checked && plan && checked.programme === (plan.programme ?? null) ? checked.requirements : undefined;

// --- the last answer, kept with a plan of this browser ----------------------------------------
// Drawn when the plan opens again, so the page does not move when the server says the same once more. Only for plans that
// are in this browser themselves: nothing of an account plan is kept here (02-architecture §3.2).

export const CHECKS_KEY = "plan-checks";
const KEPT_VERSION = 1; // goes up when `Checked` changes its shape: an answer kept before that is not read
type KeptChecks = { v: number; of: Record<string, { plan: string; result: Checked; at: number }> };
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The plan as storage gives it back, without grades: the same text before and after a reload. */
const asKept = (plan: Plan) => JSON.stringify(stripGrades(cleanPlan(plan) ?? plan));

function readChecks(storage: Store): KeptChecks["of"] {
  try {
    const kept = JSON.parse(storage.getItem(CHECKS_KEY) ?? "null") as KeptChecks | null;
    return kept?.v === KEPT_VERSION && kept.of ? kept.of : {};
  } catch {
    return {};
  }
}

function writeChecks(storage: Store, of: KeptChecks["of"]): void {
  try {
    if (Object.keys(of).length) storage.setItem(CHECKS_KEY, JSON.stringify({ v: KEPT_VERSION, of } satisfies KeptChecks));
    else storage.removeItem(CHECKS_KEY);
  } catch {
    // storage blocked or full: the next opening waits for the server
  }
}

/** The last answer for plan `id` and when it came, when it was for the plan as it is now. */
export function keptCheck(storage: Store, id: string, plan: Plan): { result: Checked; at: number } | null {
  const kept = readChecks(storage)[id];
  return kept?.result && kept.at && kept.plan === asKept(plan) ? { result: kept.result, at: kept.at } : null;
}

export const keepCheck = (storage: Store, id: string, plan: Plan, result: Checked, at: number) => writeChecks(storage, { ...readChecks(storage), [id]: { plan: asKept(plan), result, at } });

/** After a deletion: only the answers for the plans left stay. */
export const forgetChecks = (storage: Store, left: readonly Pick<LocalPlan, "id">[]) => writeChecks(storage, Object.fromEntries(Object.entries(readChecks(storage)).filter(([id]) => left.some((p) => p.id === id))));
