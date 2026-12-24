// validate_plan's answer as the planner shows it (PLAN-05): which findings belong to what, their rows and counts, and
// whether the answer is still the current one. Nothing is checked here (OPS-02). Pure: no framework.
import type { Checked, CourseInfo, Issue } from "../app/(site)/plan/actions.ts";
import { ordinal, type Plan, semesterOf } from "./plan.ts";

/** `key`: the plan (as posted) the result is for, so a result is never taken for another plan's. */
export type Check = { result: Checked | null; state: "idle" | "busy" | "paused" | "offline" | "limited"; key?: string };

export const CLASHES = new Set(["schedule_clash", "exam_clash"]);

export const clashesIn = (issues: Issue[]) => issues.filter((x) => CLASHES.has(x.code));

/** The findings that count: everything but the hints (`info`). */
export const problemsOf = (issues: Issue[]) => issues.filter((i) => i.severity !== "info");

/** The findings about one item, its own and those that name it. */
export const issuesFor = (issues: Issue[], itemId: string) => issues.filter((x) => x.item_id === itemId || x.related.includes(itemId));

/** The term a finding is about: its own, else its item's first one; "" when it is about the whole plan. */
export const issueTerm = (i: Issue, plan: Plan) => i.term ?? plan.items.find((x) => x.item_id === i.item_id)?.start_term ?? "";

/** The problems in the semester that holds `term` (the folded semester's line). */
export const semesterProblems = (issues: Issue[], plan: Plan, term: string) =>
  problemsOf(issues).filter((i) => {
    const t = issueTerm(i, plan);
    return !!t && semesterOf(t) === semesterOf(term);
  }).length;

/**
 * The checks panel: its findings by term, in time order, the whole plan (term "") last. A hint without an item is left
 * out. `problems`: how many of them are not hints.
 */
export function checkRows(result: Checked | null, plan: Plan) {
  const shown = (result?.issues ?? []).filter((i) => i.severity !== "info" || i.item_id);
  const groups = new Map<string, Issue[]>();
  for (const i of shown) {
    const key = issueTerm(i, plan);
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const order = [...groups.keys()].sort((a, b) => (a ? ordinal(a) : Infinity) - (b ? ordinal(b) : Infinity));
  return { groups: order.map((term) => ({ term, issues: groups.get(term)! })), problems: problemsOf(shown).length };
}

/**
 * Where the check is. `fresh`: the result is for the plan on screen, so its fixes can be applied. `stale`: the last
 * result stays because the check can't run. `status`: the client string key to show, or null.
 */
export function checkStatus(check: Check): { fresh: boolean; stale: boolean; status: "paused" | "offline" | "limited" | "checking" | null } {
  const { state, result } = check;
  const failed = state === "paused" || state === "offline" || state === "limited" ? state : null;
  return { fresh: state === "idle", stale: !!result && !!failed, status: failed ?? (state === "busy" && !result ? "checking" : null) };
}

/** The header's verdicts: courses that clash, counted once per pair (weekly and at the exam), and missing prerequisites. */
export function verdicts(issues: Issue[]) {
  return {
    clashes: new Set(clashesIn(issues).map((i) => [i.item_id, ...i.related].sort().join())).size,
    prereqs: issues.filter((i) => i.code.endsWith("_prereq_missing")).length,
  };
}

/** The pairs of `ids` (one term's items) that clash, once each, as "a>b" (the dashed curves between their cards). */
export function clashPairs(issues: Issue[], ids: string[]): string[] {
  const pairs = ids.flatMap((id) =>
    clashesIn(issuesFor(issues, id))
      .filter((x) => x.item_id === id)
      .flatMap((x) => x.related.filter((r) => ids.includes(r)).map((r) => [id, r].sort().join(">"))),
  );
  return [...new Set(pairs)];
}

/** A previewed plan's findings: the first ones to list and how many are problems and warnings. */
export function previewFindings(checked: Checked | null) {
  const found = checked ? problemsOf(checked.issues) : [];
  const errors = found.filter((i) => i.severity === "error").length;
  return { found, errors, warnings: found.length - errors };
}

/** "Fill this term": the suggestions that don't take the semester (`sum` ECTS now) more than 5 ECTS over the target. */
export const fillFits = (courses: CourseInfo[], sum: number, target: number) => courses.filter((c) => c.ects == null || sum + c.ects <= target + 5);
