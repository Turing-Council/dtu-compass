// validate_plan's answer as the planner shows it (PLAN-05): which findings belong to what. Nothing is checked here
// (OPS-02). Pure: no framework.
import type { Checked, CourseInfo, Issue } from "../app/(site)/plan/actions.ts";
import { type Plan, semesterOf } from "./plan.ts";
import { degreeTotal } from "./plan-view.ts";
import type { Requirements } from "./programme.ts";

/** `key`: the plan (as posted) the result is for, so a result is never taken for another version's. `of`: the id of that plan. `at`: when it came. "invalid": the server does not take this plan. */
export type Check = { result: Checked | null; state: "idle" | "busy" | "paused" | "offline" | "limited" | "invalid"; key?: string; at?: number; of?: string };

/** The check as the plan `id` may see it: every plan numbers its courses i1, i2, …, so another plan's findings would fit it. */
export const checkOf = (check: Check, id: string | undefined): Check => (check.of === id ? check : { result: null, state: "busy", of: id });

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
