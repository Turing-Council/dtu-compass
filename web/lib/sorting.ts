// The sort menu: the keys in the order of the menu, and the direction of the first press (SRCH-06). The names are texts
// (`sorting.names` in lib/i18n.ts, [first press, reversed]). Pure, tested in tests/sorting.test.mjs.
import { searchHref, type SearchState } from "./search-params.ts";

type Order = "asc" | "desc";
export const SORT_MENU: readonly (readonly [key: string, first: Order])[] = [
  ["students_per_term", "desc"],
  ["relevance", "desc"],
  ["avg_grade", "desc"],
  ["fail_pct", "asc"],
  ["rating", "desc"],
  ["workload", "asc"],
  ["best_value", "desc"],
  ["ects", "asc"],
  ["title", "asc"],
  ["code", "asc"],
];
/** Best match and best value have one direction only. */
export const canReverse = (key: string) => key !== "relevance" && key !== "best_value";

/** The address of the list with this sort: `state`'s words and filters stay. */
export function sortHref(state: SearchState, key: string, reversed = false): string {
  const first = SORT_MENU.find(([k]) => k === key)?.[1] ?? "asc";
  const order = reversed && canReverse(key) ? (first === "asc" ? "desc" : "asc") : first;
  return searchHref(state, { sort: [key], order: key === "relevance" ? [] : [order] });
}
