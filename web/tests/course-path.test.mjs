// Which addresses are course pages (proxy.ts answers 404 for the rest), and where old links lead.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coursePath, readCoursePath, tabOfHash, yearFromQuery } from "../lib/course-path.ts";

const read = (path) => readCoursePath(path.split("/").slice(3));

test("a course has four tabs, each with an address of its own", () => {
  assert.deepEqual(read("/course/02451"), { tab: "overview" });
  assert.deepEqual(read("/course/02451/"), { tab: "overview" });
  assert.deepEqual(read("/course/02451/evaluations"), { tab: "evaluations" });
  assert.deepEqual(read("/course/02451/prerequisites"), { tab: "prerequisites" });
  assert.deepEqual(read("/course/02451/official"), { tab: "official" });
});

test("an older year has the same tabs", () => {
  assert.deepEqual(read("/course/02451/2024-2025"), { year: "2024-2025", tab: "overview" });
  assert.deepEqual(read("/course/02451/2024-2025/official"), { year: "2024-2025", tab: "official" });
});

test("one part that is no tab is a year, so a wrong one is a missing year", () => {
  assert.deepEqual(read("/course/02451/not-a-year"), { year: "not-a-year", tab: "overview" });
  assert.deepEqual(read("/course/02451/overview"), { year: "overview", tab: "overview" });
  assert.deepEqual(read("/course/02451/Evaluations"), { year: "Evaluations", tab: "overview" });
});

test("the share image belongs to the course", () => {
  assert.deepEqual(read("/course/02451/opengraph-image-1abc"), { tab: "overview" });
});

test("everything else is no course page", () => {
  for (const path of ["/course/02451/2024-2025/nothing", "/course/02451/2024-2025/overview", "/course/02451/evaluations/2024-2025", "/course/02451/evaluations/official", "/course/02451/nothing/evaluations", "/course/02451/2024-2025/official/more", "/course/02451/2024-2025/"]) assert.equal(read(path), null, path);
});

test("coursePath writes what readCoursePath reads", () => {
  for (const year of [undefined, "2024-2025"])
    for (const tab of ["overview", "evaluations", "prerequisites", "official"]) {
      const at = read(coursePath("02451", tab, year));
      assert.equal(at.tab, tab);
      assert.equal(at.year, year);
    }
  assert.equal(coursePath("02451"), "/course/02451");
});

test("an old ?year= becomes a part of the path, on every tab", () => {
  assert.deepEqual(yearFromQuery([], "2024-2025"), ["2024-2025"]);
  assert.deepEqual(yearFromQuery([""], "2024-2025"), ["2024-2025"]);
  assert.deepEqual(yearFromQuery(["evaluations"], "2024-2025"), ["2024-2025", "evaluations"]);
  assert.equal(yearFromQuery(["2023-2024"], "2024-2025"), null); // the path already says it
  assert.equal(yearFromQuery([], "2024"), null);
  assert.equal(yearFromQuery([], null), null);
});

test("an old #name leads to the tab that has the part now", () => {
  assert.equal(tabOfHash("#evaluations"), "evaluations");
  assert.equal(tabOfHash("#terms"), "evaluations");
  assert.equal(tabOfHash("#before"), "prerequisites");
  assert.equal(tabOfHash("#official"), "official");
  assert.equal(tabOfHash("#grades"), null); // still on the overview
  assert.equal(tabOfHash("#constructor"), null);
  assert.equal(tabOfHash(""), null);
});
