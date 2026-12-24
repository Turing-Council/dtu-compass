import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaries } from "../lib/i18n.ts";
import { canReverse, SORT_MENU, sortHref } from "../lib/sorting.ts";
import { readState, SORTS } from "../lib/search-params.ts";

test("every row of the sort menu is a sort /search knows, with two names in each language (SRCH-06)", () => {
  for (const [key] of SORT_MENU) {
    assert.ok(key === "relevance" || key in SORTS, key);
    for (const t of Object.values(dictionaries)) assert.ok(t.sorting.names[key]?.length === 2, key);
  }
});

test("the first press sorts the useful way, reversing turns it, and words and filters stay", () => {
  const state = readState({ q: "ml", level: "BSc" });
  assert.equal(sortHref(state, "fail_pct"), "/search?q=ml&level=BSc&sort=fail_pct&order=asc");
  assert.equal(sortHref(state, "fail_pct", true), "/search?q=ml&level=BSc&sort=fail_pct&order=desc");
  assert.equal(sortHref({}, "best_value", true), "/search?sort=best_value&order=desc");
  assert.ok(!canReverse("relevance"));
});
