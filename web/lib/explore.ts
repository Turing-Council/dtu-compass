// What a sentence says about the filters, and the list behind "More like" (SRCH-01, SRCH-07, REC-01). Pure: no framework imports, tested in tests/explore.test.mjs.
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

// The list behind "More like": localStorage `discover` ({ basket: [{ code, title }], interests }), the same key /discover
// used, so lists saved there carry over (REC-07).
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
