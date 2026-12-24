// Explore page helpers (I-4: SRCH-01/07, REC-01/04, UX-05). Pure: no framework imports, tested in tests/explore.test.mjs.
import { NUMBERS, type SearchState, urlKey } from "./search-params.ts";

/** A parse_search_intent chip as the page uses it: the filter field, its value, and the words it came from. */
export type IntentChip = { field: string; value: string; text: string };
export type Pair = [key: string, value: string];

/**
 * The URL state after the intent box was read again: the filters the previous text produced (`fromText`) come off, the
 * new chips go on, and `q` becomes the topic left over. Filters the student set by hand stay. Returns the new state
 * and the pairs this text added, for the next round. Chips for fields the page has no URL key for are skipped. `said`:
 * every filter the text asks for, also one that was on already (`holds`).
 */
export function applyIntent(state: SearchState, fromText: Pair[], parsed: { query: string | null; chips: IntentChip[] }): { state: SearchState; fromText: Pair[]; said: Pair[] } {
  const next: SearchState = {};
  for (const [key, values] of Object.entries(state)) {
    if (key === "q" || key === "cursor") continue;
    const kept = values.filter((v) => !fromText.some(([k, x]) => k === key && x === v));
    if (kept.length) next[key] = kept;
  }
  const added: Pair[] = [];
  const said: Pair[] = [];
  for (const chip of parsed.chips) {
    const key = urlKey(chip.field);
    if (!key) continue;
    const value = String(chip.value);
    said.push([key, value]);
    if (next[key]?.includes(value)) continue; // already set by hand: not the text's to remove later
    next[key] = key in NUMBERS ? [value] : [...(next[key] ?? []), value];
    added.push([key, value]);
  }
  if (parsed.query?.trim()) next.q = [parsed.query.trim()];
  return { state: next, fromText: added, said: said.filter((pair) => holds(next, [pair])) };
}

/** Whether every filter a sentence set is still on. When one is gone, the sentence no longer says what is searched. */
export const holds = (state: SearchState, said: readonly Pair[]): boolean => said.every(([key, value]) => state[key]?.includes(value));

/** What was read from a text, without the chips in `off` (`field:value`): their words go back into the query. Chips the page has no filter for go back too. */
export function keepChips(read: { query: string | null; chips: IntentChip[] }, off: string[]): { query: string | null; chips: IntentChip[] } {
  const kept = read.chips.filter((c) => urlKey(c.field) && !off.includes(`${c.field}:${c.value}`));
  const words = [read.query, ...read.chips.filter((c) => !kept.includes(c)).map((c) => c.text)].filter(Boolean).join(" ");
  return { query: words || null, chips: kept };
}

// The basket behind "More like your basket": localStorage `discover` ({ basket: [{ code, title }], interests }), the
// same key /discover used, so baskets saved there carry over (REC-07). "More like this" adds to it.
export const BASKET_KEY = "discover";
const CODE = /^[A-Z0-9]{1,10}$/;
const MAX_BASKET = 20;

/** The basket's codes from the stored JSON (untrusted): valid, unique, at most 20. */
export function basketCodes(raw: string | null): string[] {
  try {
    const list: unknown = JSON.parse(raw ?? "null")?.basket;
    if (!Array.isArray(list)) return [];
    return [...new Set(list.map((c) => (c as { code?: unknown })?.code).filter((c): c is string => typeof c === "string" && CODE.test(c)))].slice(0, MAX_BASKET);
  } catch {
    return [];
  }
}

/** The stored JSON with `code` added to the basket (other fields kept), or null when it is already there or full. */
export function withBasketCode(raw: string | null, code: string): string | null {
  const codes = basketCodes(raw);
  if (!CODE.test(code) || codes.includes(code) || codes.length >= MAX_BASKET) return null;
  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? "null");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) saved = parsed as Record<string, unknown>;
  } catch {
    // unreadable: start a new basket
  }
  const basket = Array.isArray(saved.basket) ? saved.basket.filter((c) => CODE.test((c as { code?: unknown })?.code as string)) : [];
  return JSON.stringify({ ...saved, basket: [...basket, { code, title: null }] });
}

/** The stored JSON with exactly these courses on the list (known titles and other fields kept). */
export function withBasket(raw: string | null, codes: readonly string[]): string {
  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? "null");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) saved = parsed as Record<string, unknown>;
  } catch {
    // unreadable: a new list
  }
  const old = (Array.isArray(saved.basket) ? saved.basket : []) as ({ code?: unknown; title?: unknown } | null)[];
  return JSON.stringify({ ...saved, basket: codes.map((code) => ({ code, title: old.find((c) => c?.code === code)?.title ?? null })) });
}

/** One machine-readable reason from search_courses / recommend_courses (`reasons[]`). */
export type Reason = { kind: string; similar_to?: string | null; study_lines?: string[] | null; terms?: string[] | null; value?: number | null; votes?: number | null };

export type WhyStrings = {
  fits: (terms: string) => string;
  prereqs: string;
  line: (lines: string) => string;
  rated: (v: string) => string;
  light: (v: string) => string;
  n: (n: string) => string;
  like: (what: string) => string;
  words: string;
};

/**
 * The one-line "why" for a course in a row or result, from its `reasons`, in the order the API gives them. Rating and
 * workload each carry their own sample size, right after the value (UX-05). Reasons with nothing to show are skipped;
 * no reasons gives "".
 */
export function whyLine(reasons: Reason[], w: WhyStrings, fmt: { num: (v: number) => string; count: (n: number) => string; term: (t: string) => string; line: (code: string) => string; course: (code: string) => string }): string {
  const parts: string[] = [];
  for (const r of reasons) {
    if (r.kind === "fits_terms" && r.terms?.length) parts.push(w.fits(r.terms.map(fmt.term).join(", ")));
    else if (r.kind === "prereqs_met") parts.push(w.prereqs);
    else if (r.kind === "study_line" && r.study_lines?.length) parts.push(w.line(r.study_lines.map(fmt.line).join(", ")));
    else if ((r.kind === "well_rated" || r.kind === "light_workload") && r.value != null) {
      const said = (r.kind === "well_rated" ? w.rated : w.light)(fmt.num(r.value));
      parts.push(r.votes != null ? `${said} (${w.n(fmt.count(r.votes))})` : said);
    } else if (r.kind === "similar_to") parts.push(w.like(r.similar_to ? fmt.course(r.similar_to) : w.words));
  }
  const line = parts.join(" · ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}
