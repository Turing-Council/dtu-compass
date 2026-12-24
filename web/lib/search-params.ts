// The whole /search state lives in the URL, readably (SRCH-07): ?q=algorithms&level=BSc&lang=English.
// Pure functions (no framework imports), tested in tests/search-params.test.mjs.
import { otherSlots } from "./format.ts";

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
} as const;
export type FilterKey = keyof typeof FILTERS;

// `tname` is display-only (the teacher's name for the filter chip); it is never sent to the API.
const SINGLE = { q: "query", teacher: "teacher_id", tname: null, sort: "sort", order: "order", cursor: "cursor" } as const;
const NUMBER = { ects_min: "ects_min", ects_max: "ects_max", rating_min: "rating_min", workload_max: "workload_max" } as const;
// Explore (I-4): "More like this" (`like`, the recommender's basket) and "Not this" (`not`, left out of the results).
// Course codes, not search_courses parameters. `add` is the old /discover?add=CODE, read as `like`.
export const CODE_KEYS = ["like", "not"] as const;
const CODE = /^[A-Z0-9]{1,10}$/;
const isCodeKey = (key: string) => (CODE_KEYS as readonly string[]).includes(key);

export const SORTS = {
  relevance: "Best match",
  code: "Course code",
  title: "Title",
  rating: "Rating",
  workload: "Workload",
  avg_grade: "Average grade",
  fail_pct: "Fail rate",
  ects: "ECTS",
  best_value: "Best value",
  students_per_term: "Most taken",
} as const;
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/** Parsed URL state: every known key → its non-empty values, in URL order. */
export type SearchState = Record<string, string[]>;

/** The API takes 200 letters of free text (search_courses `query`); the rest of a longer one is left out. */
export const cutQuery = (text: string) => [...text].slice(0, 200).join("").trim();

export function readState(sp: Record<string, string | string[] | undefined>): SearchState {
  const state: SearchState = {};
  for (const key of [...Object.keys(SINGLE), ...Object.keys(FILTERS), ...Object.keys(NUMBER), ...CODE_KEYS]) {
    const raw = key === "like" ? [sp.like ?? [], sp.add ?? []].flat() : sp[key];
    let values = (Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]).map((v) => v.trim()).filter(Boolean);
    if (isCodeKey(key)) values = values.map((v) => v.toUpperCase()).filter((v) => CODE.test(v)).slice(0, 20); // REC-08: at most 20
    if (key in SINGLE || key in NUMBER) values = values.slice(0, 1);
    if (key === "q") values = values.map(cutQuery);
    if (key in NUMBER) values = values.filter((v) => Number.isFinite(Number(v)) && Number(v) >= 0);
    if (key === "sort") values = values.filter((v) => v in SORTS);
    if (key === "order") values = values.filter((v) => v === "asc" || v === "desc");
    if (key === "xday") values = values.filter((v) => WEEKDAYS.includes(v));
    values = [...new Set(values)];
    if (values.length) state[key] = values;
  }
  return state;
}

/** The search_courses query for a state. */
export function toQuery(state: SearchState, limit = 25): Record<string, unknown> {
  const q: Record<string, unknown> = { limit, include: ["facet_counts"] };
  for (const [key, values] of Object.entries(state)) {
    if (key in FILTERS) q[FILTERS[key as FilterKey].api] = values;
    else if (key in NUMBER) q[NUMBER[key as keyof typeof NUMBER]] = Number(values[0]);
    else if (SINGLE[key as keyof typeof SINGLE]) q[SINGLE[key as keyof typeof SINGLE]!] = values[0];
  }
  // "Day and time" means all the teaching in the chosen times. The API's `slots` is "any of them", so the other times are
  // left out too. The address keeps only what was chosen.
  if (state.slot?.length) q.exclude_slots = [...new Set([...(state.xslot ?? []), ...otherSlots(state.slot)])];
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
  return Object.entries(FILTERS).find(([, f]) => f.api === apiField)?.[0] ?? (apiField in NUMBER ? apiField : null);
}

/** Active filters (not the query, sort or cursor) as [key, value] pairs, for chips and zero-result hints. */
export function activeFilters(state: SearchState): [string, string][] {
  return Object.entries(state).flatMap(([key, values]) =>
    key in FILTERS || key in NUMBER || key === "teacher" || isCodeKey(key) ? values.map((v) => [key, v] as [string, string]) : [],
  );
}
