// What the course page says, worked out from the answer of get_courses (CRS-02 to CRS-07). Pure: no framework imports, no
// texts of its own (they come in as labels from lib/i18n.ts); tested in tests/course.test.mjs.
import type { components } from "./api/schema";
import { alternatives, countText, fill, slotCell } from "./format.ts";
import { GRADE_ORDER, type GradeCounts, gradeText, gradeTotal, isFail, sumGrades } from "./grades.ts";
import type { Level } from "./levels.ts";

/** One and many, with `{n}` in it (`countText`). */
type Words2 = readonly [string, string];

export type Term = components["schemas"]["TermHistory"];
type Course = components["schemas"]["CourseOut"];

// ---------- The big line ----------

export type Line = "heavier" | "lighter" | "lowerGrades" | "higherGrades" | "fewerPass" | "morePass" | "betterRated" | "worseRated";

/** The words of the number tiles as sentences. What is normal, or comes from a small sample, says nothing. */
export function bigLine(l: { workload: Level | null; avg_grade: Level | null; pass_pct: Level | null; rating: Level | null }): Line[] {
  const pick = (level: Level | null, low: Line, high: Line) => (level === "low" ? [low] : level === "high" ? [high] : []);
  return [...pick(l.workload, "lighter", "heavier"), ...pick(l.avg_grade, "lowerGrades", "higherGrades"), ...pick(l.pass_pct, "fewerPass", "morePass"), ...pick(l.rating, "worseRated", "betterRated")];
}

// ---------- Terms ----------

/** Terms with something to say about grades, also "hidden by DTU", newest first. */
export const gradeTerms = (history: readonly Term[]): Term[] => history.filter((t) => t.grades_hidden || t.grade_state !== "no_data").toReversed();
/** Terms with answers of students, newest first. */
export const answerTerms = (history: readonly Term[]): Term[] => history.filter((t) => Object.values(t.answer_counts).some(Boolean)).toReversed();

/** The results of some terms together. `signUps`: everyone, also those who got no grade. */
export function resultsOf(terms: readonly Term[]) {
  const all = terms.flatMap((t) => t.grade_counts ?? []);
  const sum = (key: "passed" | "failed" | "absent") => all.reduce((n, c) => n + c[key], 0);
  const counts: GradeCounts | null = sumGrades(all);
  const graded = counts ? gradeTotal(counts) : 0;
  const failedGrades = counts ? GRADE_ORDER.filter(isFail).reduce((n, g) => n + (counts[g] ?? 0), 0) : 0;
  const passed = graded - failedGrades + sum("passed");
  const failed = failedGrades + sum("failed");
  return { counts, graded, passed, failed, absent: sum("absent"), signUps: passed + failed + sum("absent") };
}

/**
 * How many people the average and the pass rate of these terms are about: everyone who signed up, less who stayed away.
 * Under `minShareN` of them neither is shown (`gradeView`). Without the counts it is `students`.
 */
export function peopleGraded(terms: readonly Term[], students: number | null): number | null {
  const { passed, failed } = resultsOf(terms);
  return passed + failed > 0 ? passed + failed : students;
}

type TermKey = "learning" | "motivation" | "feedback" | "workload";
/** The five answers to one question, over some terms; null when nobody was asked. */
export function answersOf(terms: readonly Term[], key: TermKey): number[] | null {
  const lists = terms.flatMap((t) => (t.answer_counts[key] ? [t.answer_counts[key]] : []));
  return lists.length ? [0, 1, 2, 3, 4].map((i) => lists.reduce((n, l) => n + l[i], 0)) : null;
}
export const total = (counts: readonly number[] | null): number => counts?.reduce((s, n) => s + n, 0) ?? 0;
/** The average of answers from 1 to 5; null without answers. */
export const averageAnswer = (counts: readonly number[] | null): number | null => (counts && total(counts) > 0 ? counts.reduce((s, n, i) => s + n * (i + 1), 0) / total(counts) : null);
/** "Much less" and "less" are one part of the workload bar, "more" and "much more" another. */
export const timeParts = (c: readonly number[]) => [
  { kind: "less" as const, count: c[0] + c[1] },
  { kind: "expected" as const, count: c[2] },
  { kind: "more" as const, count: c[3] + c[4] },
];

const termYear = (term: string) => Number(term.slice(0, 4));

type SpanLabels = { from: string; years: string; year: string; periodsIn: Record<string, string> };
/** "autumn 2025" for one term, "2021 to 2026" for several, "2025" when they are all of one year. `from`: "from 2021 to 2026". */
export function termSpan(terms: readonly Pick<Term, "term">[], l: SpanLabels, from = false): string {
  const names = terms.map((t) => t.term).sort();
  if (names.length === 0) return "";
  if (names.length === 1) return termInside(names[0], l.periodsIn);
  const [a, b] = [termYear(names[0]), termYear(names[names.length - 1])];
  return a === b ? fill(l.year, { a }) : fill(from ? l.from : l.years, { a, b });
}

/** A term inside a sentence: "autumn 2025". */
export const termInside = (term: string, periodsIn: Record<string, string>): string => {
  const [year, period] = term.split("-");
  return `${periodsIn[period] ?? period} ${year}`;
};

/** The codes some terms had before the course got its own. */
export const oldCodes = (terms: readonly Term[]): string[] => [...new Set(terms.flatMap((t) => t.inherited_from_code ?? []))];

/** The first term with the course's own code, when every term with an older code came before it. */
export function firstOwnTerm(history: readonly Term[]): string | null {
  const own = history.findIndex((t) => !t.inherited_from_code);
  return own > 0 && history.slice(own).every((t) => !t.inherited_from_code) ? history[own].term : null;
}

/** "3 students got 12 and 2 students got 10", best grade first. */
export function gradeList(counts: GradeCounts, l: { got: Words2; and: string }, tag: string): string {
  const parts = GRADE_ORDER.toReversed().flatMap((g) => (counts[g] ? [fill(countText(counts[g], l.got, tag), { grade: gradeText(g) })] : []));
  return joined(parts, l.and);
}

/** "a", "a and b", "a, b and c". */
export const joined = (parts: readonly string[], and: string): string => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} ${and} ${parts[parts.length - 1]}`);

// ---------- Average grade by term ----------

/**
 * Where the averages stand, from 0 (bottom) to 1 (top). The scale holds every average and what is usual at DTU, with some
 * room, and has a line at every second grade that is not right beside the usual one.
 */
export function averageScale(values: readonly number[], usual: number | null) {
  const all = usual == null ? [...values] : [...values, usual];
  const low = Math.floor(Math.min(...all) / 2) * 2;
  const bottom = Math.min(...all) - low < 0.3 && low > -3 ? low - 1 : low;
  const top = Math.max(...all) + 0.4;
  const at = (v: number) => (v - bottom) / (top - bottom);
  const lines: number[] = [];
  for (let v = Math.ceil(bottom / 2) * 2; v < top; v += 2) if (usual == null || Math.abs(v - usual) > 0.7) lines.push(v);
  return { at, lines };
}

// ---------- Prerequisites ----------

type Group = { kind: string; any_of: string[] };
export type Need = { need: "one" | "this" | "all"; codes: string[] };

/**
 * DTU's groups as rows a person can read: "One of these" for a group with a choice. Groups of one course are all needed, so
 * they stand together: "All of these", or "This one" when there is only one.
 */
export function needs(groups: readonly Group[]): Need[] {
  const rows: Need[] = [];
  const seen = new Set<string>();
  let single: Need | null = null;
  for (const g of groups) {
    const codes = [...new Set(g.any_of)];
    const key = codes.toSorted().join();
    if (codes.length === 0 || seen.has(key)) continue;
    seen.add(key);
    if (codes.length > 1) rows.push({ need: "one", codes });
    else if (single) {
      single.codes.push(codes[0]);
      single.need = "all";
    } else rows.push((single = { need: "this", codes }));
  }
  return rows;
}

/** What DTU requires, and what it only recommends ("academic" and "recommended" are both no condition to sign up). */
export function beforeCourse(c: Pick<Course, "prerequisites" | "prerequisite_hints">) {
  const groups = c.prerequisites ?? [];
  const hints = c.prerequisite_hints ?? [];
  // DTU's sentence, which arrives in pieces; the order is DTU's.
  const words = (required: boolean) => joinWords(hints.filter((h) => (h.kind === "mandatory") === required).map((h) => h.text_untrusted));
  const required = needs(groups.filter((g) => g.kind === "mandatory"));
  const requiredWords = words(true);
  return {
    required,
    requiredWords,
    recommended: needs(groups.filter((g) => g.kind !== "mandatory")),
    words: words(false),
    /** Every course named, once. */
    codes: [...new Set(groups.flatMap((g) => g.any_of))],
    /** You can sign up without any of it. */
    free: required.length === 0 && !requiredWords,
  };
}

/** The courses it opens: those that require it, and those it is only recommended for. */
export function afterCourse(c: Pick<Course, "unlocks">): { required: string[]; recommended: string[] } {
  const of = (required: boolean) => [...new Set((c.unlocks ?? []).filter((u) => (u.kind === "mandatory") === required).map((u) => u.code))];
  const required = of(true);
  return { required, recommended: of(false).filter((code) => !required.includes(code)) };
}

/** It has never run: no term, no earlier year and no older code. Then grades and answers are still to come. */
export const isNewCourse = (c: Pick<Course, "discontinued" | "previous_codes" | "available_years" | "stats">): boolean =>
  !c.discontinued && c.previous_codes.length === 0 && (c.available_years ?? []).length < 2 && !c.stats?.history?.length && (c.stats?.grade.state ?? "no_data") === "no_data";

function joinWords(pieces: readonly string[]): string {
  const texts = [...new Set(pieces.map((p) => p.replace(/\s+/g, " ").trim()))].filter(Boolean);
  return texts.reduce((all, t) => (all === "" ? t : `${all}${/[.,;:!?]$/.test(all) ? "" : ","} ${t}`), "");
}

/** Cuts a text at its course codes, so they can be links: ["Same as ", "02450", "."]. Every second piece is a code. */
export const splitCodes = (text: string): string[] => text.split(/\b(\d{5}|\d{2}[A-Z]\d{2})\b/);

// ---------- Teaching ----------

export type TeachingLabels = {
  weekdays: readonly string[];
  periodsIn: Record<string, string>;
  periods: Record<string, string>;
  and: string;
  or: string;
  slot: string;
  slots: string;
  noTime: string;
  noTerm: string;
  weeks: Words2;
  autumnMonths: string;
  springMonths: string;
  bothMonths: string;
  threeWeeks: string;
  campus: string;
  lastTaught: string;
};

const HALF = ["8–12", "13–17", "18–22"];
const PERIOD_ORDER = ["autumn", "jan", "spring", "jun", "jul", "aug"];
const cellsOf = (slots: readonly string[]) => slots.flatMap((s) => slotCell(s) ?? []).sort((a, b) => a.day - b.day || a.half - b.half);
const cellKey = (slots: readonly string[]) => cellsOf(slots).map((c) => `${c.day}${c.half}`).join();

/** One week to draw: its places with the slot codes in them, and what stands above it when there is more than one week. */
export type Week = { season: "E" | "F" | null; option: [number, number] | null; cells: { day: number; half: number; codes: string[] }[] };

/**
 * The weeks of a course: one per season and per schedule to choose from. A course that has the same times in autumn and in
 * spring gets one week, with both codes in its places.
 */
export function courseWeeks(c: Pick<Course, "slots" | "schedule_groups">): Week[] {
  const [autumn, spring] = (["E", "F"] as const).map((season) => alternatives(c.slots, c.schedule_groups, season, false));
  const draw = (alts: string[][], season: "E" | "F" | null): Week[] =>
    alts.map((slots, i) => ({ season, option: alts.length > 1 ? [i + 1, alts.length] : null, cells: cellsOf(slots).map(({ day, half, season: s, block }) => ({ day, half, codes: [`${s}${block}`] })) }));
  if (autumn.length === 1 && spring.length === 1 && cellKey(autumn[0]) === cellKey(spring[0])) {
    const [a] = draw(autumn, null);
    const [s] = draw(spring, null);
    return [{ ...a, cells: a.cells.map((cell, i) => ({ ...cell, codes: [...cell.codes, ...s.cells[i].codes] })) }];
  }
  return [...draw(autumn, "E"), ...draw(spring, "F")];
}

/** When and where, in words: "Tuesday 13–17, slot F4A. 13 weeks, February to May, Lyngby campus." */
export function teachingText(c: Pick<Course, "slots" | "schedule_groups" | "offered_periods" | "span_periods" | "duration_weeks" | "discontinued" | "academic_year"> & { campus: string | null }, l: TeachingLabels): string {
  const known = PERIOD_ORDER.filter((p) => c.offered_periods.includes(p));
  const long = known.filter((p) => p === "autumn" || p === "spring");
  const short = known.filter((p) => p !== "autumn" && p !== "spring");
  const weeks = courseWeeks(c);
  const joiner = (c.span_periods ?? 1) > 1 ? l.and : l.or;
  const sentences: string[] = [];

  if (c.discontinued && known.length > 0) sentences.push(fill(l.lastTaught, { term: termInside(lastTerm(c.academic_year, known), l.periodsIn) }));
  if (known.length === 0) sentences.push(l.noTerm);
  // With several weeks the pictures say the times, each with its own words above it.
  // (A course that takes most of the week says it better as a picture too.)
  if (weeks.length === 1 && weeks[0].cells.length <= 4) {
    const cells = weeks[0].cells;
    const days = [...new Set(cells.map((x) => x.day))].map((day) => {
      const halves = cells.filter((x) => x.day === day).map((x) => x.half);
      return `${l.weekdays[day]} ${halves.length === 2 && halves[0] === 0 && halves[1] === 1 ? "8–17" : halves.map((h) => HALF[h]).join(` ${l.and} `)}`;
    });
    const perSeason = cells[0].codes.map((_, i) => joined([...new Set(cells.map((x) => x.codes[i]))], l.and));
    sentences.push(`${joined(days, l.and)}, ${fill(cells.length > 1 || (perSeason.length > 1 && joiner === l.and) ? l.slots : l.slot, { codes: perSeason.join(` ${joiner} `) })}`);
  } else if (weeks.length === 0 && long.length > 0) sentences.push(l.noTime);

  if (!c.discontinued && long.length > 0) {
    // A course over two terms starts in the one DTU names.
    const months = long[0] === "autumn" && (c.span_periods ?? 1) > 1 ? l.bothMonths : long.length === 2 ? joined(long.map((p) => l.periodsIn[p]), l.or) : long[0] === "autumn" ? l.autumnMonths : l.springMonths;
    sentences.push(c.duration_weeks ? `${countText(c.duration_weeks, l.weeks)}, ${months}` : upper(months));
  }
  if (!c.discontinued && short.length > 0) {
    const names = joined(short.map((p) => l.periodsIn[p]), joiner);
    sentences.push(fill(l.threeWeeks, { periods: upper(names) }));
  }
  const text = sentences.map(upper).join(". ");
  return `${text}${c.campus ? `, ${fill(l.campus, { name: c.campus })}` : ""}.`;
}

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The last term of an academic year ("2024-2025") that a course ran in: autumn lies in its first year, the rest in its second. */
function lastTerm(academicYear: string, periods: readonly string[]): string {
  const [first, second] = academicYear.split("-");
  const p = periods[periods.length - 1];
  return `${p === "autumn" ? first : second}-${p}`;
}

/** "2026-2027" → "2026–2027". */
export const yearText = (year: string): string => year.replace("-", "–");

/** About how many lines a text of DTU's takes when `width` characters fit on one: to know whether it starts short. */
export function textLines(html: string, width: number): number {
  return html
    .split(/<br\s*\/?>|<\/(?:p|li|ul|ol)>|\n/i)
    .map((line) => line.split(/<[^>]*>/).join("").replace(/&\w+;/g, " ").trim().length)
    .reduce((lines, n) => lines + Math.ceil(n / width), 0);
}
