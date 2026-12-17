// Small helpers shared by the planner's client components (no React, no framework imports).
import { isMain, type Item, type LocalPlan, period, type Plan, spanTerms, timeline } from "@/lib/plan";
import type { Checked, CourseInfo, Issue } from "./actions";

export type S = Record<string, string>;
export type Info = Record<string, CourseInfo>;

/** Fills `{key}` placeholders in a client string. */
export const fill = (t: string, vars: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

/** "1 course" / "3 courses" from the `<key>1` and `<key>N` client strings. */
export const plural = (s: S, key: string, n: number) => fill(s[`${key}${n === 1 ? "1" : "N"}`], { n });

const PERIOD_NAMES = {
  en: { autumn: "Autumn", jan: "January", spring: "Spring", jun: "June", jul: "July", aug: "August" },
  da: { autumn: "Efterår", jan: "Januar", spring: "Forår", jun: "Juni", jul: "Juli", aug: "August" },
} as const;

/** "2027-autumn" → "Autumn 2027" / "Efterår 2027". */
export function termName(term: string, locale: "en" | "da"): string {
  const names: Record<string, string> = PERIOD_NAMES[locale];
  return `${names[period(term)] ?? period(term)} ${term.slice(0, 4)}`;
}

export const ectsText = (n: number, locale: "en" | "da") => n.toLocaleString(locale === "da" ? "da-DK" : "en", { maximumFractionDigits: 1 });

/** The terms an item occupies, from its own span or the course's (PLAN-12). */
export const itemTerms = (i: Item, info: Info) => spanTerms(i.start_term, i.span_periods ?? info[i.code]?.span ?? 1, info[i.code]?.weeks);

/** ECTS per occupied term, split by duration (13 weeks for autumn and spring, 3 for the short periods); failed: none. */
export function itemShares(i: Item, info: Info): Map<string, number> {
  const ects = info[i.code]?.ects;
  const terms = itemTerms(i, info);
  const out = new Map<string, number>();
  if (ects == null || i.status === "failed") return out;
  const weeks = terms.map((t) => (period(t) === "autumn" || period(t) === "spring" ? 13 : 3));
  const sum = weeks.reduce((a, b) => a + b, 0);
  terms.forEach((t, k) => out.set(t, (ects * weeks[k]) / sum));
  return out;
}

/**
 * The timeline's terms and ECTS per term: the check's numbers when we have them, otherwise our own sum from the cached
 * course details. `goal`: the per-semester target times the main terms shown (the header's dial).
 */
export function summary(plan: Plan, local: LocalPlan, info: Info, checked: Checked | null) {
  const terms = timeline(plan, plan.items.flatMap((i) => itemTerms(i, info)), local.until, local.summer);
  const ects = new Map<string, number>();
  if (checked) for (const r of checked.ects) ects.set(r.term, r.ects);
  else for (const i of plan.items) for (const [t, n] of itemShares(i, info)) ects.set(t, (ects.get(t) ?? 0) + n);
  const total = [...ects.values()].reduce((a, b) => a + b, 0);
  const semesters = terms.filter(isMain).length;
  return { terms, ects, total, semesters, goal: plan.ects_target * semesters };
}

// Pills (DESIGN.md): a solid secondary pill and the white primary pill. On phones (below md) every control is at
// least 44 px tall and every field has 16 px text, so iOS doesn't zoom on focus (UX-02); `min-h` also wins over the
// board's `h-8`/`h-9` overrides. Desktop density is unchanged, except on touch screens (tablets), which get the 44 px too.
// Press: the `tactile` utility (globals.css: scale .97, off for popup triggers, disabled and reduced motion).
export const PHONE = "(max-width: 767.98px)";
export const BTN =
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-border-strong bg-glass px-3.5 text-caption font-medium text-foreground tactile select-none hover:bg-glass-hover disabled:pointer-events-none disabled:opacity-50 max-md:min-h-11 max-md:px-4 pointer-coarse:min-h-11";
export const BTN_PRIMARY =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-primary px-5 text-body font-medium text-primary-foreground press-highlight tactile hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-50";
export const FIELD = "h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-body text-card-foreground focus-visible:border-ring";
export const SELECT = "h-9 min-w-0 rounded-md border border-input bg-card px-2 text-caption text-card-foreground focus-visible:border-ring max-md:min-h-11 max-md:text-base pointer-coarse:min-h-11";
/** Hatched background: clashes are never colour alone (UX-01); the text "Clash" goes with it. */
export const HATCH = { backgroundImage: "repeating-linear-gradient(135deg, color-mix(in oklab, var(--destructive) 30%, transparent) 0 3px, transparent 3px 7px)" };

/**
 * An issue in the visitor's language, built from the check's structured facts (`codes`, `missing_any_of`, `term`, `slot`,
 * ...), so every message names its courses whatever the language. `n` and `target` are the semester's ECTS.
 */
export function issueText(s: S, locale: "en" | "da", tn: (t: string) => string, i: Issue): string {
  const list = (xs: string[], type: "conjunction" | "disjunction") => new Intl.ListFormat(locale, { type }).format(xs);
  const where = [i.slot ?? i.exam_slot, i.term && i.code !== "ects_off_target" ? tn(i.term) : null].filter(Boolean).join(", ");
  const periods: Record<string, string> = PERIOD_NAMES[locale];
  return fill(s[`i_${i.code}`] ?? s.i_other, {
    code: i.codes[0] ?? "",
    other: list(i.codes.slice(1), "conjunction"),
    any_of: list(i.missing_any_of, "disjunction"),
    term: i.term ? tn(i.term) : "",
    where: where ? ` (${where})` : "",
    offered: list(i.offered_periods.map((p) => (periods[p] ?? p).toLowerCase()), "disjunction"),
    n: i.ects != null ? ectsText(i.ects, locale) : "",
    target: i.target ?? "",
  });
}
