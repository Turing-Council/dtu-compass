// validate_plan's answer as the planner shows it (PLAN-05): which findings belong to what, their rows and counts, and
// whether the answer is still the current one. Nothing is checked here (OPS-02). Pure: no framework.
import type { Checked, CourseInfo, Issue } from "../app/(site)/plan/actions.ts";
import { type Plan, semesterOf } from "./plan.ts";

/** `key`: the plan (as posted) the result is for, so a result is never taken for another plan's. `at`: when it came. */
export type Check = { result: Checked | null; state: "idle" | "busy" | "paused" | "offline" | "limited"; key?: string; at?: number };

/** The clashes among the findings: all that a shared plan shows. */
export const clashesIn = (issues: Issue[]) => issues.filter((i) => i.code === "schedule_clash" || i.code === "exam_clash");

/** Whether one of these findings is about the semester that holds `term`. */
export const inSemester = (issues: Issue[], plan: Plan, term: string) =>
  issues.some((i) => {
    const t = i.term ?? plan.items.find((x) => x.item_id === i.item_id)?.start_term;
    return !!t && semesterOf(t) === semesterOf(term);
  });

/** The findings that count: everything but the hints (`info`). */
export const problemsOf = (issues: Issue[]) => issues.filter((i) => i.severity !== "info");

/**
 * Where the check is. `fresh`: the result is for the plan on screen, so its fixes can be applied. `stale`: the last
 * result stays because the check can't run. `status`: the client string key to show, or null.
 */
export function checkStatus(check: Check): { fresh: boolean; stale: boolean; status: "paused" | "offline" | "limited" | "checking" | null } {
  const { state, result } = check;
  const failed = state === "paused" || state === "offline" || state === "limited" ? state : null;
  return { fresh: state === "idle", stale: !!result && !!failed, status: failed ?? (state === "busy" && !result ? "checking" : null) };
}

/** A previewed plan's findings: the first ones to list and how many are problems and warnings. */
export function previewFindings(checked: Checked | null) {
  const found = checked ? problemsOf(checked.issues) : [];
  const errors = found.filter((i) => i.severity === "error").length;
  return { found, errors, warnings: found.length - errors };
}

/** "Fill this term": the suggestions that don't take the semester (`sum` ECTS now) more than 5 ECTS over the target. */
export const fillFits = (courses: CourseInfo[], sum: number, target: number) => courses.filter((c) => c.ects == null || sum + c.ects <= target + 5);
