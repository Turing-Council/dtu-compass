// Pure display helpers (no framework imports, so node:test can load this file directly).

/** A number with fixed decimals, or null for missing data (CAT-11: never render 0 for "no data"). */
export function fixed(v: number | null | undefined, digits = 1, tag = "en"): string | null {
  return v == null ? null : v.toLocaleString(tag, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** ECTS without a trailing ".0": 5, 7.5, 2.5. `tag` is the number-format locale (default English). */
export function ects(v: number | null | undefined, tag = "en"): string | null {
  return v == null ? null : v.toLocaleString(tag, { maximumFractionDigits: 1 });
}

/** A share in whole percent: "74%", in Danish "74 %" (the space never breaks). Null for missing data. */
export function percent(v: number | null | undefined, tag = "en"): string | null {
  return v == null ? null : `${fixed(v, 0, tag)}${tag.startsWith("da") ? "\u00a0" : ""}%`;
}

/** An ISO date as people read it: "4 Jun 2026", long "4 June 2026". Always UTC, so server and browser agree. */
export function dateText(iso: string, locale: "en" | "da" = "en", month: "short" | "long" = "short"): string {
  return new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", { day: "numeric", month, year: "numeric", timeZone: "UTC" }).format(new Date(iso));
}

/** Fills `{name}` in a plain text: fill("{n} answers", { n: 12 }). A name without a value stays. */
export const fill = (text: string, vars: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));

/** The right word for a count from a pair with `{n}` in it: countText(1318, ["{n} answer", "{n} answers"]) → "1,318 answers". */
export const countText = (n: number, [one, many]: readonly [string, string], tag = "en"): string => fill(n === 1 ? one : many, { n: n.toLocaleString(tag) });

const PERIODS: Record<string, string> = {
  autumn: "Autumn",
  jan: "January",
  spring: "Spring",
  jun: "June",
  jul: "July",
  aug: "August",
};

/** "autumn" → "Autumn", "jun" → "June"; unknown values pass through. `names` is the locale's table. */
export function periodLabel(p: string, names: Record<string, string> = PERIODS): string {
  return names[p] ?? p;
}

/** "2025-autumn" → "Autumn 2025"; anything else passes through. */
export function termLabel(term: string, names: Record<string, string> = PERIODS): string {
  const m = /^(\d{4})-(\w+)$/.exec(term);
  return m && names[m[2]] ? `${names[m[2]]} ${m[1]}` : term;
}

/** karakterer.dtu.dk exam period of a term: autumn and January → Winter-<year of autumn>, the rest Summer-<year>. */
export function examPeriod(term: string): string | null {
  const m = /^(\d{4})-(\w+)$/.exec(term);
  if (!m) return null;
  const year = Number(m[1]);
  if (m[2] === "autumn") return `Winter-${year}`;
  if (m[2] === "jan") return `Winter-${year - 1}`;
  return `Summer-${year}`;
}

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;
export const HALVES = ["8–12", "13–17"] as const;

// DTU's weekly timetable: block -> [day index, half (0 morning, 1 afternoon, 2 evening)].
const BLOCKS: Record<string, [number, number]> = {
  "1A": [0, 0],
  "1B": [3, 1],
  "2A": [0, 1],
  "2B": [3, 0],
  "3A": [1, 0],
  "3B": [4, 1],
  "4A": [1, 1],
  "4B": [4, 0],
  "5A": [2, 0],
  "5B": [2, 1],
  "7": [1, 2],
};

/** Where a slot code (E1A, F7) sits in the week, or null for codes outside the grid. */
export function slotCell(slot: string): { season: "E" | "F"; day: number; half: number; block: string } | null {
  const m = /^([EF])(\d[AB]?)$/.exec(slot);
  const cell = m && BLOCKS[m[2]];
  return cell ? { season: m[1] as "E" | "F", day: cell[0], half: cell[1], block: m[2] } : null;
}

/** The slot codes of one place in the week, autumn and spring: Tuesday 13–17 → E4A, F4A. Empty where DTU has no teaching. */
export function slotsAt(day: number, half: number): string[] {
  const block = Object.keys(BLOCKS).find((b) => BLOCKS[b][0] === day && BLOCKS[b][1] === half);
  return block ? [`E${block}`, `F${block}`] : [];
}

/** Every slot code of the week that is not in `slots`. */
export function otherSlots(slots: readonly string[]): string[] {
  return ["E", "F"].flatMap((season) => Object.keys(BLOCKS).map((b) => season + b)).filter((s) => !slots.includes(s));
}

/**
 * The alternative schedules of a course in one season (E autumn, F spring), each a list of slot codes to attend
 * together. Without `groups` (a cached older copy, a course with one schedule) the slots are the one alternative; a
 * schedule with no slot of the season keeps its alternatives as named, as the plan checker does (`fallback`; off to
 * list only what the season has).
 */
export function alternatives(slots: string[], groups: string[][] | undefined, season: "E" | "F", fallback = true): string[][] {
  const all = (groups?.length ? groups : [slots]).map((g) => g.filter((c) => slotCell(c)));
  const mine = all.map((g) => g.filter((c) => c[0] === season)).filter((g) => g.length);
  const found = mine.length || !fallback ? mine : all.filter((g) => g.length);
  return found.filter((g, i) => found.findIndex((h) => h.join() === g.join()) === i);
}

/**
 * One alternative per course so that no two share a cell: the plan checker's search (fewest alternatives first), so the
 * week never shows a clash the checks do not report. `courses[i][n]` is the cells of alternative n of course i. Returns
 * the chosen n per course, or null when there is none (a real clash).
 */
export function assignAlternatives(courses: string[][][]): number[] | null {
  const order = courses.map((_, i) => i).sort((a, b) => courses[a].length - courses[b].length || a - b);
  const pick = courses.map(() => 0);
  const used = new Set<string>();
  let budget = 50_000; // as the checker: a runaway search gives up and the caller falls back
  const place = (k: number): boolean => {
    if (k === order.length) return true;
    const i = order[k];
    for (let n = 0; n < courses[i].length && budget-- > 0; n++) {
      const cells = courses[i][n];
      if (cells.some((c) => used.has(c))) continue;
      cells.forEach((c) => used.add(c));
      pick[i] = n;
      if (place(k + 1)) return true;
      cells.forEach((c) => used.delete(c));
    }
    return false;
  };
  return place(0) ? pick : null;
}

/** "E1A" → "Mon 8–12"; null for unknown codes. */
export function slotTime(slot: string, days: readonly string[] = DAYS): string | null {
  const c = slotCell(slot);
  if (!c) return null;
  return `${days[c.day]} ${c.half === 2 ? "18–22" : HALVES[c.half]}`;
}

/** Weekly times of a set of slot codes, in week order and without repeats: ["Mon 8–12", "Thu 13–17"]. */
export function slotTimes(slots: string[], days: readonly string[] = DAYS): string[] {
  const cells = slots.flatMap((s) => {
    const c = slotCell(s);
    return c ? [{ c, s }] : [];
  });
  cells.sort((a, b) => a.c.day - b.c.day || a.c.half - b.c.half);
  return [...new Set(cells.map(({ s }) => slotTime(s, days)!))];
}

/** What a course says about when it runs (a search hit and a course page both have these fields). */
export type CourseTimes = { offered_periods: string[]; slots: string[]; schedule_groups?: string[][] };
/** The words `whenParts` needs; `i18n.parts` has them all. */
export type WhenLabels = { periodsIn: Record<string, string>; days: readonly string[]; daysIn: readonly string[]; or: string; threeWeeks: string; noTime: string; noTimeIn: string; noTerm: string };

const PERIOD_ORDER = ["autumn", "jan", "spring", "jun", "jul", "aug"];

/** Cells of one schedule as short text; a morning and an afternoon of one day are one: "Wed 8–17", "Mon 8–12, Thu 13–17". */
function cellTimes(slots: string[], days: readonly string[]): string {
  const halves = new Map<number, Set<number>>();
  for (const s of slots) {
    const c = slotCell(s);
    if (c) halves.set(c.day, (halves.get(c.day) ?? new Set()).add(c.half));
  }
  return [...halves]
    .sort(([a], [b]) => a - b)
    .flatMap(([day, set]) => {
      const full = set.has(0) && set.has(1);
      const times = [...set].sort().filter((h) => !full || h === 2).map((h) => (h === 2 ? "18–22" : HALVES[h]));
      return (full ? ["8–17", ...times] : times).map((t) => `${days[day]} ${t}`);
    })
    .join(", ");
}

/**
 * When a course runs, in two parts: the periods ("Autumn or spring") and the time ("Tue 13–17", "No fixed time", "3 weeks").
 * The time is null when it would not say which period it belongs to, or when the period itself is not given.
 * `inside`: the time stands inside a sentence, which matters for Danish days ("tir", not "Tir").
 */
export function whenParts(c: CourseTimes, l: WhenLabels, inside = false): { periods: string; time: string | null } {
  const known = PERIOD_ORDER.filter((p) => c.offered_periods.includes(p));
  if (known.length === 0) return { periods: l.noTerm, time: null };
  const names = known.map((p) => l.periodsIn[p] ?? p);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} ${l.or} ${names[names.length - 1]}`;
  const periods = list[0].toUpperCase() + list.slice(1);
  const long = known.filter((p) => p === "autumn" || p === "spring");
  if (long.length === 0) return { periods, time: l.threeWeeks };
  const days = inside ? l.daysIn : l.days;
  const times = long.map((p) => [...new Set(alternatives(c.slots, c.schedule_groups, p === "autumn" ? "E" : "F", false).map((g) => cellTimes(g, days)))].join(` ${l.or} `));
  if (known.length === 1) return { periods, time: times[0] || (inside ? l.noTimeIn : l.noTime) };
  // More than one period: only a time that is the same in all of them.
  return { periods, time: long.length === known.length && times.every((t) => t === times[0]) ? times[0] || null : null };
}

/** The cells a course takes in a week, for the small week picture: its first schedule, in the first period that has times. */
export function weekCells(c: CourseTimes): { day: number; half: number }[] {
  for (const season of ["E", "F"] as const) {
    if (!c.offered_periods.includes(season === "E" ? "autumn" : "spring")) continue;
    const [first] = alternatives(c.slots, c.schedule_groups, season, false);
    if (first) return first.flatMap((s) => slotCell(s) ?? []).map(({ day, half }) => ({ day, half }));
  }
  return [];
}

/** Initials for an avatar: "Anne Marie Jensen" → "AJ". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
