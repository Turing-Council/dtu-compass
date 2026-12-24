// The last searches, for the search panel while nothing is typed. Kept in this browser only, never sent anywhere, and the
// student can clear them there. Pure: tested in tests/last-searches.test.mjs.
export const SEARCHES_KEY = "searches";
export const MAX_SEARCHES = 5;
const MAX_LENGTH = 200;

/** The stored JSON (untrusted): texts, newest first, at most five. */
export function lastSearches(raw: string | null): string[] {
  try {
    const list: unknown = JSON.parse(raw ?? "null");
    if (!Array.isArray(list)) return [];
    return list.filter((x): x is string => typeof x === "string" && x.trim() !== "" && x.length <= MAX_LENGTH).slice(0, MAX_SEARCHES);
  } catch {
    return [];
  }
}

/** The stored JSON with `text` first; the same words in another case count as the same search. */
export function withSearch(raw: string | null, text: string): string {
  const t = text.trim().replace(/\s+/g, " ").slice(0, MAX_LENGTH);
  const rest = lastSearches(raw);
  return JSON.stringify((t ? [t, ...rest.filter((x) => x.toLowerCase() !== t.toLowerCase())] : rest).slice(0, MAX_SEARCHES));
}
