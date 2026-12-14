// MSc programme progress (PLAN-13, CAT-16, ADR-014): the shape `validate_plan` returns as `requirements`, plus the pure
// helpers behind the programme ring and the requirements panel. No React and no `@/` imports, so node:test loads it.
// Swap the hand-written types for the generated API type once the backend has it.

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

/** DTU's diagram order (ADR-014). */
export const RING_ORDER: CategoryKind[] = ["programme", "thesis", "elective", "foundation"];

/** Lists longer than this fold away behind a disclosure and get a filter box. */
export const FOLD_AFTER = 8;

type Strings = Record<string, string>;
type Msg = { key: string; vars?: Record<string, string | number> };

/** Fills `{x}` placeholders (same as the planner's `fill`; it lives in a file that imports `@/`). */
export const say = (s: Strings, m: Msg) => (s[m.key] ?? m.key).replace(/\{(\w+)\}/g, (all, k: string) => (m.vars && k in m.vars ? String(m.vars[k]) : all));

export const num = (n: number, locale: string) => n.toLocaleString(locale === "da" ? "da-DK" : "en", { maximumFractionDigits: 1 });

/** Only https links from the data become `href`s. */
export const httpsUrl = (u: string) => (u.startsWith("https://") ? u : null);

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * The rule badge and the progress line of a group, built from its fields and never from DTU's wording.
 * The target of a "fill the rest" group is what the category needs beyond the other groups' minimum ECTS.
 */
export function groupRule(cat: CategoryProgress, g: GroupProgress, locale: string): { rule: Msg; progress: Msg } {
  const { min_ects: min, max_ects: max, min_courses: mc } = g;
  const msg = (key: string, vars: Record<string, number> = {}): Msg => ({ key, vars: Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, num(v, locale)])) });
  const courses = (total: number) => msg("prog_progCourses", { n: g.courses.length, total });
  const ects = (total: number) => msg("prog_progEcts", { n: g.planned_ects, total });
  if (mc != null && mc > 0) {
    if (mc === 1) return { rule: msg(g.codes.length === 1 ? "prog_ruleRequired" : "prog_ruleOneOf"), progress: courses(1) };
    return { rule: msg("prog_ruleChoose", { n: mc, count: g.codes.length }), progress: courses(mc) };
  }
  if (min != null) {
    if (max === min) return { rule: msg("prog_ruleChooseEcts", { n: min }), progress: ects(min) };
    if (max != null) return { rule: msg("prog_ruleRangeEcts", { min, max }), progress: ects(min) };
    return { rule: msg("prog_ruleAtLeastEcts", { n: min }), progress: ects(min) };
  }
  if (max != null) return { rule: msg("prog_ruleUpTo", { max }), progress: ects(max) };
  const rest = Math.max(0, cat.required_ects - sum(cat.groups.filter((o) => o !== g).map((o) => o.min_ects ?? 0)));
  return { rule: msg("prog_ruleFill", { n: rest }), progress: ects(rest) };
}

export type ChipState = "passed" | "planned" | "none";
export const chipState = (code: string, status: CodeStatus): ChipState => status[code] ?? "none";

export const folds = (codes: string[]) => codes.length > FOLD_AFTER;

/** Codes whose code or title contains `q` (case-insensitive); an empty query keeps all. */
export function filterCodes(codes: string[], q: string, titles: Record<string, string>) {
  const n = q.trim().toLowerCase();
  return n ? codes.filter((c) => c.toLowerCase().includes(n) || (titles[c] ?? "").toLowerCase().includes(n)) : codes;
}

/** The category's name; a thesis that is not placed yet says so (thesis placement is a later phase). */
export function categoryName(s: Strings, c: CategoryProgress) {
  return s[c.kind === "thesis" && c.planned_ects === 0 ? "prog_thesisUnplaced" : `prog_${c.kind}`];
}

/** The ring's `aria-label`: totals first, then each category. */
export function ringSummary(s: Strings, r: Requirements, locale: string) {
  const planned = sum(r.categories.map((c) => c.planned_ects));
  const passed = sum(r.categories.map((c) => c.passed_ects));
  const parts = ringCategories(r).map((c) => say(s, { key: "prog_ariaPart", vars: { name: categoryName(s, c), planned: num(c.planned_ects, locale), required: num(c.required_ects, locale) } }));
  return say(s, { key: "prog_aria", vars: { name: r.programme_name, planned: num(planned, locale), total: num(r.total_ects, locale), passed: num(passed, locale), parts: parts.join("; ") } });
}

export const ringCategories = (r: Requirements) => RING_ORDER.flatMap((k) => r.categories.filter((c) => c.kind === k));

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
