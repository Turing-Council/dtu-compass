// The questions of "New plan" and "Edit plan" (PLAN-01, PLAN-13, ACC-01). Pure: callers pass `now`.
import type { Change } from "./plan-changes.ts";
import { capital, fill, type Locale, programmeText, type S, termIn } from "./plan-text.ts";
import { termStarted } from "./plan-view.ts";
import { addTerms, defaultStart, isMain, mainTerms, ordinal, type Plan } from "./plan.ts";
import { intakeOf, intakeTerms, type Programme, START_OPTIONS } from "./programme.ts";

/** The value of "Another programme or exchange". */
export const OTHER = "other";
/** `programme`: a code, OTHER, or null while nothing is chosen. `title`: null until the student types a name. */
export type FormValues = { programme: string | null; start: string; semesters: number; title: string | null; target: number };

/** "Human-Centered Artificial Intelligence" → "HCAI"; a name with one capital stays whole. */
export function shortName(name: string): string {
  const capitals = name.replace(/^(MSc|BSc|BEng) in /, "").match(/\p{Lu}/gu) ?? [];
  return capitals.length > 1 ? capitals.join("") : name;
}

/** The name the form proposes until the student types one. */
export function proposedName(s: S, programmes: readonly Programme[], programme: string | null): string {
  if (programme === OTHER) return s.nameExchange;
  const p = programmes.find((x) => x.code === programme);
  return p ? fill(s.nameProgramme, { name: shortName(p.name) }) : s.nameOther;
}

/** "MSc in Business Analytics", also when the data says the level itself. */
export const programmeName = (s: S, p: Programme) => (/^(MSc|Kandidat) /.test(p.name) ? p.name : fill(s.mscIn, { name: p.name }));

/** "MSc in Business Analytics, started autumn 2026"; "starts" while that is still to come. `s`: t.plan.client. */
export function aboutPlan(s: S, programmes: readonly Programme[], plan: Plan, now: Date, locale: Locale): string {
  const known = programmes.find((p) => p.code === plan.programme);
  const start = fill(termStarted(plan.start_term, now) ? s.startedIn : s.startsIn, { term: termIn(plan.start_term, locale) });
  const what = known ? programmeName(s, known) : plan.programme && programmeText(plan.programme);
  return what ? `${what}, ${start}` : capital(start);
}

/**
 * The semesters a plan can have started in. A programme: from the first one its rules cover. Another one: from four years
 * ago. `keep`: a start the plan already has stays in the list.
 */
export function startTerms(programmes: readonly Programme[], programme: string | null, now: Date, keep?: string): string[] {
  const p = programmes.find((x) => x.code === programme);
  const terms = p ? intakeTerms(p.intake_from, now) : mainTerms(addTerms(defaultStart(now), -24), START_OPTIONS + 8);
  return [...new Set(keep ? [...terms, keep] : terms)].sort((a, b) => ordinal(a) - ordinal(b));
}

/** The start after another programme is chosen: the same one when it can stay, else the coming or the last one. */
export function startFor(terms: string[], start: string, now: Date): string {
  const at = intakeOf(start);
  return terms.includes(start) ? start : terms.includes(at) ? at : terms.includes(defaultStart(now)) ? defaultStart(now) : terms.at(-1)!;
}

export const firstValues = (now: Date): FormValues => ({ programme: null, start: defaultStart(now), semesters: 2, title: null, target: 30 });

/** The answers a plan already gives. */
export const valuesOf = (plan: Plan, programmes: readonly Programme[]): FormValues => ({
  programme: programmes.some((p) => p.code === plan.programme) ? plan.programme! : OTHER,
  start: plan.start_term,
  semesters: 2,
  title: plan.title,
  target: plan.ects_target,
});

/** The box under the questions: a master's is two years; for another one, the semesters asked for. Null: nothing chosen yet. */
export function lengthOf(v: FormValues): { terms: string[]; ects: number; msc: boolean } | null {
  if (!v.programme) return null;
  const msc = v.programme !== OTHER;
  const terms = mainTerms(isMain(v.start) ? v.start : intakeOf(v.start), msc ? 4 : v.semesters);
  return { terms, ects: terms.length * 30, msc };
}

/** The new, empty plan, and the last term to show (LocalPlan.until): as many semesters as it will have. */
export function formPlan(s: S, programmes: readonly Programme[], v: FormValues): { plan: Plan; until: string } {
  const last = lengthOf(v)!.terms.at(-1)!;
  const plan: Plan = {
    title: v.title?.trim().slice(0, 120) || proposedName(s, programmes, v.programme),
    programme: v.programme === OTHER ? null : v.programme,
    start_term: v.start,
    ects_target: v.target,
    items: [],
  };
  return { plan, until: addTerms(last, 1) };
}

/** All answers of "Edit plan" as one change; null when nothing is new. Courses stay where they are, an empty name keeps the old one. */
export function editChange(s: S, programmes: readonly Programme[], plan: Plan, v: FormValues): Change | null {
  // A programme we have no rules for has no row of its own in the list: OTHER leaves it as it is.
  const known = programmes.some((p) => p.code === plan.programme);
  const programme = v.programme === OTHER ? (known ? null : (plan.programme ?? null)) : v.programme;
  const next = { title: v.title?.trim().slice(0, 120) || plan.title, programme, start_term: v.start, ects_target: v.target };
  const same = next.title === plan.title && next.programme === (plan.programme ?? null) && next.start_term === plan.start_term && next.ects_target === plan.ects_target;
  if (same) return null;
  const rest = next.programme === (plan.programme ?? null) && next.start_term === plan.start_term;
  const named = rest && next.ects_target === plan.ects_target;
  const label = named ? fill(s.didRename, { name: next.title }) : rest && next.title === plan.title ? fill(s.didTarget, { n: next.ects_target }) : s.didEdit;
  return { edit: (p) => ({ ...p, ...next }), label };
}
