// "Add to your calendar" (PLAN-08): which semesters can be chosen and what is sent for one. Pure.
import { itemTerms, type Info } from "./plan-view.ts";
import { addTerms, isMain, mainTerms, ordinal, type Plan, semesterOf, stripGrades, termAt } from "./plan.ts";

const inFile = (plan: Plan) => plan.items.filter((i) => i.status === "planned" || i.status === "enrolled");

/** The autumn and spring terms from the current one to the last one of the plan, at least one. */
export function calendarTerms(plan: Plan, info: Info, now: Date): string[] {
  const from = mainTerms(ordinal(plan.start_term) > ordinal(termAt(now)) ? plan.start_term : termAt(now), 1)[0];
  const last = Math.max(ordinal(from), ...plan.items.flatMap((i) => itemTerms(i, info)).map(ordinal));
  return Array.from({ length: last - ordinal(from) + 1 }, (_, n) => addTerms(from, n)).filter(isMain);
}

/** Only this semester's courses, without grades. A course over several semesters is in it with this one alone. */
export function calendarPlan(plan: Plan, info: Info, term: string): Plan {
  const items = inFile(plan).filter((i) => itemTerms(i, info).includes(term));
  return stripGrades({ title: plan.title, programme: null, start_term: term, ects_target: plan.ects_target, items: items.map((i) => ({ ...i, start_term: term, span_periods: 1 })) });
}

/** Whether a semester has no course for the file but 3-week ones: these are never in it. */
export const onlyShort = (plan: Plan, info: Info, term: string) =>
  !calendarPlan(plan, info, term).items.length && inFile(plan).some((i) => itemTerms(i, info).some((t) => semesterOf(t) === semesterOf(term)));

/** The semester the window starts on: the next one with a course that goes in the file, else the first. */
export const calendarStart = (plan: Plan, info: Info, terms: string[]) => terms.find((t) => calendarPlan(plan, info, t).items.length > 0) ?? terms[0];

/** "my-hcai-plan-2027-autumn.ics" */
export const calendarFileName = (jsonName: string, term: string) => jsonName.replace(/\.json$/, `-${term}.ics`);
