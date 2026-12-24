// The whole /search state lives in the URL, readably (SRCH-07): ?q=algorithms&level=BSc&lang=English.
// Pure functions (no framework imports), tested in tests/search-params.test.mjs.
import { otherSlots } from "./format.ts";

export const PAGE_SIZE = 24; // SRCH-08: never more than 50 per page

/** Multi-value filters: URL key → search_courses parameter. Values are the API's own strings; labels are in lib/i18n.ts. */
export const FILTERS = {
  level: { api: "levels" },
  lang: { api: "languages" },
  period: { api: "periods" },
  dept: { api: "departments" },
  exam: { api: "exam_forms" },
  scale: { api: "grading_scales" },
  slot: { api: "slots" },
  xslot: { api: "exclude_slots" },
  xday: { api: "exclude_days" },
  campus: { api: "campuses" },
  aids: { api: "aids" },
  examiner: { api: "examiners" },
  weeks: { api: "durations" },
  line: { api: "study_lines" },
} as const;
export type FilterKey = keyof typeof FILTERS;

// Filters with choices of two values ("July and August", "01 and 02 Compute"). A form without scripts sends one value for a
// ticked box: "jul,aug".
const JOINED = ["period", "dept", "weeks"];

// `tname` is display-only (the teacher's name for the filter chip); it is never sent to the API.
const SINGLE = { q: "query", teacher: "teacher_id", tname: null, sort: "sort", order: "order", cursor: "cursor" } as const;

/** Number filters: the URL key is the search_courses parameter. `end`: the end of the scale where the filter lets everything through, so it is not set. */
export const NUMBERS = {
  workload_max: { min: 1, max: 5, end: "max" },
  avg_grade_min: { min: -3, max: 12, end: "min" },
  avg_grade_max: { min: -3, max: 12, end: "max" },
  pass_pct_min: { min: 0, max: 100, end: "min" },
  rating_min: { min: 1, max: 5, end: "min" },
  ects_min: { min: 2.5, max: 30, end: "min" },
  ects_max: { min: 2.5, max: 30, end: "max" },
} as const;
export type NumberKey = keyof typeof NUMBERS;

/** A number filter's value from the URL: `null` when it lets everything through, `undefined` when it is not a value of this filter. */
function readNumber(key: NumberKey, raw: string): string | null | undefined {
  const { min, max, end } = NUMBERS[key];
  const n = Number(raw);
  if (!Number.isFinite(n) || (min >= 0 && n < 0)) return undefined;
  if (end === "min") return n <= min ? null : n > max ? undefined : raw;
  return n >= max ? null : n < min ? undefined : raw;
}

// Explore (I-4): "More like this" (`like`, the recommender's basket) and "Not this" (`not`, left out of the results).
// Course codes, not search_courses parameters. `add` is the old /discover?add=CODE, read as `like`.
export const CODE_KEYS = ["like", "not"] as const;
export const MAX_LIKE = 20; // REC-08
const CODE = /^[A-Z0-9]{1,10}$/;
const isCodeKey = (key: string) => (CODE_KEYS as readonly string[]).includes(key);

/**
 * The ten orders of the sort menu, as they stand in it: the search_courses sort key → its first direction ("Best rated",
 * "Fewest ECTS"). The other one is "Reverse the order". `null`: it has only one.
 */
export const SORTS = {
  students_per_term: "desc",
  relevance: null,
  avg_grade: "desc",
  fail_pct: "asc",
  rating: "desc",
  workload: "asc",
  best_value: null,
  ects: "asc",
  title: "asc",
  code: "asc",
} as const;
export type SortKey = keyof typeof SORTS;
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** Parsed URL state: every known key → its non-empty values. The filters stand in the order they were chosen (the URL's). */
export type SearchState = Record<string, string[]>;
type Params = Record<string, string | string[] | undefined>;

/** The API takes 200 letters of free text (search_courses `query`); the rest of a longer one is left out. */
export const cutQuery = (text: string) => [...text].slice(0, 200).join("").trim();

export function readState(sp: Params): SearchState {
  return readChecked(sp).state;
}

/** `readState`, and how many filters in the address could not be used ("level=xyz", "ects_min=abc"). */
function readChecked(sp: Params): { state: SearchState; bad: number } {
  const state: SearchState = {};
  let bad = 0;
  const inUrl = Object.keys(sp).filter((k) => k in FILTERS || k in NUMBERS);
  for (const key of [...Object.keys(SINGLE), ...inUrl, ...CODE_KEYS]) {
    const raw = key === "like" ? [sp.like ?? [], sp.add ?? []].flat() : sp[key];
    let values = (Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]).map((v) => v.trim()).filter(Boolean);
    if (JOINED.includes(key)) values = values.flatMap((v) => v.split(",")).filter(Boolean);
    if (isCodeKey(key)) values = values.map((v) => v.toUpperCase()).filter((v) => CODE.test(v)).slice(0, MAX_LIKE);
    if (key in SINGLE || key in NUMBERS) values = values.slice(0, 1);
    if (key === "q") values = values.map(cutQuery);
    if (key in NUMBERS) {
      const read = values.map((v) => readNumber(key as NumberKey, v));
      bad += read.filter((v) => v === undefined).length;
      values = read.filter((v): v is string => typeof v === "string");
    }
    if (key === "sort") values = values.filter((v) => v in SORTS);
    if (key === "order") values = values.filter((v) => v === "asc" || v === "desc");
    if (key === "xday") {
      const days = values.filter((v) => WEEKDAYS.includes(v));
      bad += values.length - days.length;
      values = days;
    }
    values = [...new Set(values)];
    if (values.length) state[key] = values;
  }
  return { state, bad };
}

/** What the catalogue knows, as far as it decides which filter values are real (get_dataset_info). */
export type Known = {
  levels: string[];
  languages: string[];
  periods: string[];
  departments: { code: string }[];
  exam_forms: string[];
  grading_scales: string[];
  slots: string[];
  campuses: string[];
  aids: string[];
  examiners: string[];
  durations_weeks: number[];
  study_lines: { code: string }[];
};

// Real values that this year's catalogue may not have: a link with one of them is not wrong, it only finds nothing.
const ALWAYS: Partial<Record<FilterKey, readonly string[]>> = {
  level: ["BSc", "MSc", "BEng", "PhD"],
  period: ["autumn", "jan", "spring", "jun", "jul", "aug"],
  slot: ["E", "F"].flatMap((s) => ["1A", "1B", "2A", "2B", "3A", "3B", "4A", "4B", "5A", "5B", "7"].map((b) => s + b)),
};
ALWAYS.xslot = ALWAYS.slot;

/**
 * The state of an address, checked against the catalogue: a filter value it does not know is left out and counted in
 * `bad`, so an old or mistyped link still finds courses. Letter case does not matter ("level=bsc").
 */
export function readKnownState(sp: Params, info: Known): { state: SearchState; bad: number } {
  const { state, bad: numbers } = readChecked(sp);
  let bad = numbers;
  const known: Record<Exclude<FilterKey, "xday">, readonly string[]> = {
    level: info.levels,
    lang: info.languages,
    period: info.periods,
    dept: info.departments.map((d) => d.code),
    exam: info.exam_forms,
    scale: info.grading_scales,
    slot: info.slots,
    xslot: info.slots,
    campus: info.campuses,
    aids: info.aids,
    examiner: info.examiners,
    weeks: info.durations_weeks.map(String),
    line: info.study_lines.map((l) => l.code),
  };
  for (const [key, list] of Object.entries(known)) {
    if (!state[key]) continue;
    const real = new Map([...(ALWAYS[key as FilterKey] ?? []), ...list].map((v) => [v.toLowerCase(), v]));
    const values = [...new Set(state[key].flatMap((v) => real.get(v.toLowerCase()) ?? []))];
    bad += state[key].filter((v) => !real.has(v.toLowerCase())).length;
    if (values.length) state[key] = values;
    else delete state[key];
  }
  return { state, bad };
}

/**
 * The order the list is in: the one chosen, or Best match with words and Most taken without. Best match needs words. In an
 * address without `order` the sort is ascending, as in search_courses, so old links keep their order.
 */
export function sortOf(state: SearchState): { key: SortKey; reversed: boolean } {
  const chosen = state.sort?.[0] as SortKey | undefined;
  if (!chosen || (chosen === "relevance" && !state.q)) return { key: state.q ? "relevance" : "students_per_term", reversed: false };
  const first = SORTS[chosen];
  return { key: chosen, reversed: first !== null && (state.order?.[0] ?? "asc") !== first };
}

const direction = (key: SortKey, reversed: boolean) => (SORTS[key] === null ? null : reversed === (SORTS[key] === "asc") ? "desc" : "asc");

/** The change that puts the list in this order. The order a list has anyway stays out of the address. */
export function sortChange(state: SearchState, key: SortKey, reversed = false): SearchState {
  const plain = sortOf({ q: state.q }).key === key && !reversed;
  return { sort: plain ? [] : [key], order: !plain && direction(key, reversed) === "desc" ? ["desc"] : [] };
}

/** The address of the list in another order: the words and filters stay. */
export const sortHref = (state: SearchState, key: SortKey, reversed = false): string => searchHref({ ...state, ...sortChange(state, key, reversed), cursor: [] });

/** Autumn or spring, when only one of the two is chosen: the times in the other one do not count then. */
export function oneTerm(periods: readonly string[]): "autumn" | "spring" | null {
  const [autumn, spring] = [periods.includes("autumn"), periods.includes("spring")];
  return autumn === spring ? null : autumn ? "autumn" : "spring";
}

/** The letter of the season's slot codes, when only one of autumn and spring is chosen. */
function oneSeason(state: SearchState): "E" | "F" | null {
  const term = oneTerm(state.period ?? []);
  return term && (term === "autumn" ? "E" : "F");
}

/** The search_courses query for a state. */
export function toQuery(state: SearchState, limit = PAGE_SIZE): Record<string, unknown> {
  const q: Record<string, unknown> = { limit, include: ["facet_counts", "grade_counts"] };
  for (const [key, values] of Object.entries(state)) {
    if (key === "sort" || key === "order") continue;
    if (key === "weeks") q.durations = values.map(Number);
    else if (key in FILTERS) q[FILTERS[key as FilterKey].api] = values;
    else if (key in NUMBERS) q[key] = Number(values[0]);
    else if (SINGLE[key as keyof typeof SINGLE]) q[SINGLE[key as keyof typeof SINGLE]!] = values[0];
  }
  const { key, reversed } = sortOf(state);
  if (key !== "relevance") q.sort = key;
  if (direction(key, reversed) === "desc") q.order = "desc"; // ascending is the tool's own default
  // "Day and time" means all the teaching in the chosen times. The API's `slots` is "any of them", so the other times are
  // left out too. The address keeps only what was chosen. In a search for autumn alone the times in spring do not count.
  if (state.slot?.length) {
    const season = oneSeason(state);
    const mine = state.slot.filter((s) => s[0] === season);
    if (mine.length) q.slots = mine; // else both seasons, or a link with a time of the other one only
    q.exclude_slots = [...new Set([...(state.xslot ?? []), ...otherSlots(state.slot).filter((s) => !mine.length || s[0] === season)])];
  }
  // The search page is always an explicit search (Enter or the button): a long natural-language query may rank
  // by meaning (SRCH-01). Only autocomplete uses the default `auto`.
  if (q.query) q.mode = "submit";
  return q;
}

/** The shared CourseFilter (recommend_courses' `filter`) for a state: its filters, without query, sort or page. */
export function toFilter(state: SearchState): Record<string, unknown> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { limit, include, query, mode, sort, order, cursor, ...filter } = toQuery(state);
  return filter;
}

/** `/search?…` for `state` with `change` applied: a key → new values (empty removes it). Drops the cursor. */
export function searchHref(state: SearchState, change: SearchState = {}): string {
  const params = new URLSearchParams();
  const next = { ...state, cursor: [], ...change };
  for (const [key, values] of Object.entries(next)) for (const v of values) params.append(key, v);
  const s = params.toString();
  return s ? `/search?${s}` : "/search";
}

/** State without one value of one key, e.g. to remove a single filter chip. */
export function without(state: SearchState, key: string, value?: string): SearchState {
  const rest = (state[key] ?? []).filter((v) => value !== undefined && v !== value);
  return { ...state, [key]: rest };
}

/** The URL key for a search_courses filter field (a parse_search_intent chip's `field`), or null if the page has none. */
export function urlKey(apiField: string): string | null {
  return Object.entries(FILTERS).find(([, f]) => f.api === apiField)?.[0] ?? (apiField in NUMBERS ? apiField : null);
}

/** Active filters (not the query, sort or cursor) as [key, value] pairs, for chips and zero-result hints. */
export function activeFilters(state: SearchState): [string, string][] {
  return Object.entries(state).flatMap(([key, values]) =>
    key in FILTERS || key in NUMBERS || key === "teacher" || isCodeKey(key) ? values.map((v) => [key, v] as [string, string]) : [],
  );
}
