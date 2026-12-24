import { test } from "node:test";
import assert from "node:assert/strict";
import { backOf, COMPARE_IN_NAV, FOOTER_SECTIONS, HEADER_SECTIONS, inLocale, ownSearch, sectionOf, TAB_SECTIONS } from "../lib/nav.ts";

test("sectionOf: which place of the site a page belongs to, in both languages", () => {
  for (const [path, section] of [
    ["/", "courses"], ["/da", "courses"], ["/search", "courses"], ["/course/02452", "courses"], ["/da/course/02452/2024-2025", "courses"],
    ["/plan", "plan"], ["/da/plan/import", "plan"], ["/compare", "compare"], ["/saved", "saved"],
    ["/plans", null], ["/about", null], ["/account", null], ["/approvals/x", null], ["/data", null],
  ]) assert.equal(sectionOf(path), section, path);
});

test("backOf: a way back only one step down", () => {
  assert.equal(backOf("/course/02452"), "courses");
  assert.equal(backOf("/da/plan/import"), "plan");
  for (const path of ["/", "/da", "/plan", "/search", "/about", "/courses"]) assert.equal(backOf(path), null, path);
});

test("a missing course: the server (which sees the rewritten path) and the browser draw the same header", () => {
  for (const f of [sectionOf, backOf, ownSearch]) assert.equal(f("/da/course-not-found"), f("/da/course/00199"), f.name);
});

test("ownSearch: home and the results have a field of their own", () => {
  for (const path of ["/", "/da", "/search", "/da/search"]) assert.ok(ownSearch(path), path);
  for (const path of ["/about", "/course/02452", "/plan"]) assert.ok(!ownSearch(path), path);
});

test("inLocale: the same page in the other language, with its query", () => {
  assert.equal(inLocale("/", "", "da"), "/da");
  assert.equal(inLocale("/search", "q=a&level=BSc", "da"), "/da/search?q=a&level=BSc");
  assert.equal(inLocale("/da/search", "q=a", "en"), "/search?q=a");
  assert.equal(inLocale("/da", "", "en"), "/");
  assert.equal(inLocale("/data", "", "da"), "/da/data"); // not mistaken for a prefix
});

test("Compare is in the header and the footer or in neither, never in the tab bar", () => {
  assert.equal(HEADER_SECTIONS.includes("compare"), COMPARE_IN_NAV);
  assert.equal(FOOTER_SECTIONS.includes("compare"), COMPARE_IN_NAV);
  assert.deepEqual([...TAB_SECTIONS], ["courses", "plan", "saved"]);
});
