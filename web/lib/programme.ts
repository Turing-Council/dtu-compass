// MSc programme progress (PLAN-13, CAT-16, ADR-014): the shape `validate_plan` returns as `requirements`, plus the pure
// helpers behind the programme ring and the requirements panel. No React and no `@/` imports, so node:test loads it.
// Swap the hand-written types for the generated API type once the backend has it.
import { ects } from "./format.ts";
import { addTerms, defaultStart, isMain, mainTerms, ordinal } from "./plan.ts";

export type CategoryKind = "foundation" | "programme" | "elective" | "thesis";
export type GroupProgress = {
  id: string;
  label: string;
  codes: string[];
  min_ects: number | null;
  max_ects: number | null;
  min_courses: number | null;
  /** Includes the passed ECTS. */
  planned_ects: number;
  passed_ects: number;
  /** The codes counted in this group. */
  courses: string[];
  met: boolean;
};
export type CategoryProgress = { kind: CategoryKind; required_ects: number; planned_ects: number; passed_ects: number; groups: GroupProgress[] };
export type Requirements = {
  programme: string;
  programme_name: string;
  /** "2025-autumn" */
  intake: string;
  total_ects: number;
  source_url: string;
  spec_url: string;
  categories: CategoryProgress[];
  item_category: { item_id: string; category: CategoryKind }[];
  not_counted: string[];
  notes_untrusted: string[];
};

/** A course's state in the plan, by code; a code that is not a key is not in the plan. */
export type CodeStatus = Record<string, "passed" | "planned">;

/** The order of the parts of a degree, in the ring (clockwise from 12 o'clock) and in every list. */
export const RING_ORDER: CategoryKind[] = ["programme", "foundation", "elective", "thesis"];

/** Lists longer than this fold away behind a disclosure and get a filter box. */
export const FOLD_AFTER = 8;

type Strings = Record<string, string>;
type Vars = Record<string, string | number | null>;

/** Fills `{x}` placeholders in the string `key` (same as the planner's `fill`, which lives in a file that imports `@/`). */
export const say = (s: Strings, key: string, vars: Vars = {}) => (s[key] ?? key).replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));

/** Only https links from the data become `href`s. */
export const httpsUrl = (u: string) => (u.startsWith("https://") ? u : null);

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * The rule badge and the progress line of a group, built from its fields and never from DTU's wording.
 * A "fill the rest" group's target is what the category needs beyond the other groups: each counts its minimum ECTS or
 * what is planned in it if that is more, capped at its maximum. Nothing left: "Everything else in this block", no number.
 */
export function groupRule(cat: CategoryProgress, g: GroupProgress, s: Strings, locale: string): { rule: string; progress: string } {
  const { min_ects: min, max_ects: max, min_courses: mc } = g;
  const e = (v: number) => ects(v, locale);
  const courses = (total: number) => say(s, "prog_progCourses", { n: g.courses.length, total });
  const inEcts = (total: number) => say(s, "prog_progEcts", { n: e(g.planned_ects), total: e(total) });
  if (mc != null && mc > 0) {
    if (mc === 1) return { rule: say(s, g.codes.length === 1 ? "prog_ruleRequired" : "prog_ruleOneOf"), progress: courses(1) };
    return { rule: say(s, "prog_ruleChoose", { n: mc, count: g.codes.length }), progress: courses(mc) };
  }
  if (min != null) {
    if (max === min) return { rule: say(s, "prog_ruleChooseEcts", { n: e(min) }), progress: inEcts(min) };
    if (max != null) return { rule: say(s, "prog_ruleRangeEcts", { min: e(min), max: e(max) }), progress: inEcts(min) };
    return { rule: say(s, "prog_ruleAtLeastEcts", { n: e(min) }), progress: inEcts(min) };
  }
  if (max != null) return { rule: say(s, "prog_ruleUpTo", { max: e(max) }), progress: inEcts(max) };
  const claimed = sum(cat.groups.filter((o) => o !== g).map((o) => Math.min(Math.max(o.min_ects ?? 0, o.planned_ects), o.max_ects ?? Infinity)));
  const rest = cat.required_ects - claimed;
  if (rest <= 0) return { rule: say(s, "prog_ruleRest"), progress: say(s, "prog_progPlanned", { n: e(g.planned_ects) }) };
  return { rule: say(s, "prog_ruleFill", { n: e(rest) }), progress: inEcts(rest) };
}

/** Codes whose code or title contains `q` (case-insensitive); an empty query keeps all. */
export function filterCodes(codes: string[], q: string, titles: Record<string, string>) {
  const n = q.trim().toLowerCase();
  return n ? codes.filter((c) => c.toLowerCase().includes(n) || (titles[c] ?? "").toLowerCase().includes(n)) : codes;
}

/** The category's name; a thesis that is not placed yet says so (thesis placement is a later phase). */
export function categoryName(s: Strings, c: CategoryProgress) {
  return s[c.kind === "thesis" && c.planned_ects === 0 ? "prog_thesisUnplaced" : `prog_${c.kind}`];
}

export const ringCategories = (r: Requirements) => RING_ORDER.flatMap((k) => r.categories.filter((c) => c.kind === k));

/** The ring's name for a screen reader: the sum first, then each part. `status` false: a plan that does not say what is passed. */
export function ringSummary(s: Strings, r: { rules: Requirements | null; planned: number; passed: number; total: number | null; status?: boolean }, locale: string) {
  const n = (v: number) => ects(v, locale);
  const sumText = r.total === null ? `${n(r.planned)} ${s.ectsPlanned}.` : say(s, r.status === false ? "ringAriaPlain" : "ringAria", { planned: n(r.planned), total: n(r.total), passed: n(r.passed) });
  const parts = r.rules ? ringCategories(r.rules).map((c) => say(s, "ringAriaPart", { name: s[`part_${c.kind}`], planned: n(c.planned_ects), required: n(c.required_ects) })) : [];
  return [sumText, ...parts].join(" ");
}

/** How far a part of the degree is, in a few words: "All planned", "42.5 of 50 planned", "30 ECTS left, free choice". */
export function partState(s: Strings, c: CategoryProgress, locale: string, status = true): string {
  if (status && c.passed_ects >= c.required_ects) return s.allPassed;
  if (c.planned_ects >= c.required_ects) return s.allPlanned;
  if (c.planned_ects > 0) return say(s, "partPlanned", { n: ects(c.planned_ects, locale), total: ects(c.required_ects, locale) });
  return say(s, c.kind === "elective" ? "freeChoice" : "ectsLeft", { n: ects(c.required_ects, locale) });
}

export type Arc = { kind: CategoryKind; start: number; end: number; plannedEnd: number; passedEnd: number };

/**
 * Angles (degrees, clockwise from 12 o'clock) of each segment, sized by required ECTS. Every segment is shortened by
 * `gap` degrees in total (half at each end) so neighbours are separated; the planned and passed ends are clamped to the segment.
 */
export function ringArcs(cats: CategoryProgress[], gap: number): Arc[] {
  const total = sum(cats.map((c) => c.required_ects)) || 1;
  let at = 0;
  return cats.map((c) => {
    const sweep = (c.required_ects / total) * 360;
    const start = at + gap / 2;
    const len = Math.max(0, sweep - gap);
    at += sweep;
    const frac = (n: number) => (c.required_ects > 0 ? Math.min(1, Math.max(0, n / c.required_ects)) : 0);
    return { kind: c.kind, start, end: start + len, plannedEnd: start + len * frac(c.planned_ects), passedEnd: start + len * frac(c.passed_ects) };
  });
}

/** An SVG arc path along a circle, from angle `a0` to `a1` (degrees clockwise from 12 o'clock). */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number) {
  const pt = (a: number) => {
    const t = ((a - 90) * Math.PI) / 180;
    return `${(cx + r * Math.cos(t)).toFixed(2)} ${(cy + r * Math.sin(t)).toFixed(2)}`;
  };
  return `M ${pt(a0)} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${pt(a1)}`;
}

/** An MSc programme with rules (get_dataset_info `programmes`). */
export type Programme = { code: string; name: string; intake_from: string };

/** How many autumn and spring terms from today a plan can start in (the planner's start options). */
export const START_OPTIONS = 5;

/** The intakes a plan can pick for a programme: September (autumn) and February (spring) from its first covered one to the last start option. */
export function intakeTerms(from: string, now: Date): string[] {
  const n = ordinal(mainTerms(defaultStart(now), START_OPTIONS).at(-1)!) - ordinal(from);
  return Array.from({ length: Math.max(0, n) + 1 }, (_, k) => addTerms(from, k)).filter(isMain);
}

/** The intake a first term belongs to (PLAN-05 semester rule): autumn or January is that September, spring to August that February. */
export const intakeOf = (term: string) => (term.endsWith("-autumn") ? term : term.endsWith("-jan") ? `${Number(term.slice(0, 4)) - 1}-autumn` : `${term.slice(0, 4)}-spring`);

/** "2025-autumn" → "September 2025", "2026-spring" → "February 2026". */
export const intakeName = (s: Strings, term: string) => say(s, term.endsWith("autumn") ? "prog_intakeAutumn" : "prog_intakeSpring", { year: term.slice(0, 4) });

/**
 * The plan's programme and first term after the student picks `code` ("" = none) while the first term is `start`: the
 * first term becomes its intake when that is a valid one, else the coming one (or the latest covered one).
 */
export function pickProgramme(programmes: Programme[], code: string, start: string, now: Date): { programme: string | null; start_term: string } {
  const p = programmes.find((x) => x.code === code);
  if (!p) return { programme: null, start_term: start };
  const options = intakeTerms(p.intake_from, now);
  const coming = defaultStart(now);
  const at = intakeOf(start);
  return { programme: p.code, start_term: options.includes(at) ? at : options.includes(coming) ? coming : (options.at(-1) ?? start) };
}

/**
 * Each course's state in the plan: passed if any copy passed, else planned. A failed course is not "in plan" (it can be
 * planned again), and neither is an item the programme doesn't count (`notCounted`, e.g. before the intake): the chips agree with the counts.
 */
export function codeStatus(items: { item_id: string; code: string; status: string }[], notCounted: string[] = []): CodeStatus {
  const out: CodeStatus = {};
  for (const i of items) if (i.status !== "failed" && !notCounted.includes(i.item_id)) out[i.code] = i.status === "passed" || out[i.code] === "passed" ? "passed" : "planned";
  return out;
}

/** Every course code the programme's groups list, once. */
export const curriculumCodes = (r: Requirements) => [...new Set(r.categories.flatMap((c) => c.groups.flatMap((g) => g.codes)))];

/** Each plan item's category, by item id (`POLY` / `PROG` / `ELEC` on the board). */
export const itemCategories = (r: Requirements | null | undefined): Record<string, CategoryKind> => Object.fromEntries((r?.item_category ?? []).map((x) => [x.item_id, x.category]));

/** How many of the programme's requirement groups are met. */
export function metCount(r: Requirements) {
  // An open list ("fill the rest") has no requirement of its own, so it would count as met while empty.
  const groups = r.categories.flatMap((c) => c.groups).filter((g) => g.min_ects != null || g.min_courses != null);
  return { met: groups.filter((g) => g.met).length, total: groups.length };
}
