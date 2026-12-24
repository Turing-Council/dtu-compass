import { test } from "node:test";
import assert from "node:assert/strict";
import { activeFilters, readState, searchHref, toFilter, toQuery, without } from "../lib/search-params.ts";
import { examPeriod, initials, slotCell, slotTime, slotTimes, termLabel } from "../lib/format.ts";

test("readState keeps known keys, drops blanks, invalid numbers, sorts and weekdays", () => {
  const s = readState({
    q: " algorithms ",
    level: ["BSc", "BSc", "MSc", ""],
    ects_min: "abc",
    ects_max: "10",
    sort: "nope",
    xday: ["fri", "funday"],
    junk: "x",
  });
  assert.deepEqual(s, { q: ["algorithms"], level: ["BSc", "MSc"], ects_max: ["10"], xday: ["fri"] });
});

test("toQuery maps URL keys to search_courses parameters", () => {
  const q = toQuery(readState({ q: "ml", lang: "English", ects_min: "5", sort: "rating", cursor: "abc", tname: "Ann" }));
  assert.deepEqual(q, {
    limit: 25,
    include: ["facet_counts"],
    query: "ml",
    mode: "submit", // SRCH-01: a submitted search may rank by meaning
    sort: "rating",
    cursor: "abc",
    languages: ["English"],
    ects_min: 5,
  });
  assert.equal(toQuery(readState({ lang: "English" })).mode, undefined);
});

test("toFilter keeps only the filters (recommend_courses' CourseFilter)", () => {
  const f = toFilter(readState({ q: "ml", lang: "English", ects_min: "5", sort: "rating", cursor: "abc", teacher: "p1", xday: "fri" }));
  assert.deepEqual(f, { languages: ["English"], ects_min: 5, teacher_id: "p1", exclude_days: ["fri"] });
});

test("searchHref keeps the other filters and drops the cursor", () => {
  const s = readState({ q: "ml", level: ["BSc", "MSc"], cursor: "abc" });
  assert.equal(searchHref(s), "/search?q=ml&level=BSc&level=MSc");
  assert.equal(searchHref(without(s, "level", "BSc")), "/search?q=ml&level=MSc");
  assert.equal(searchHref(s, { cursor: ["next"] }), "/search?q=ml&cursor=next&level=BSc&level=MSc");
  assert.equal(searchHref({}), "/search");
});

test("activeFilters lists filters but not query, sort or cursor", () => {
  const s = readState({ q: "ml", sort: "rating", level: "BSc", ects_min: "5", teacher: "p1" });
  assert.deepEqual(activeFilters(s), [
    ["teacher", "p1"],
    ["level", "BSc"],
    ["ects_min", "5"],
  ]);
});

test("slots map onto DTU's week grid", () => {
  assert.deepEqual(slotCell("E1A"), { season: "E", day: 0, half: 0, block: "1A" });
  assert.equal(slotTime("F2B"), "Thu 8–12");
  assert.equal(slotTime("E7"), "Tue 18–22");
  assert.equal(slotCell("June"), null);
  assert.deepEqual(slotTimes(["F2B", "F2A", "E2A", "June"]), ["Mon 13–17", "Thu 8–12"]);
});

test("terms, exam periods and initials", () => {
  assert.equal(termLabel("2025-autumn"), "Autumn 2025");
  assert.equal(termLabel("weird"), "weird");
  assert.equal(examPeriod("2025-autumn"), "Winter-2025");
  assert.equal(examPeriod("2026-jan"), "Winter-2025");
  assert.equal(examPeriod("2026-jun"), "Summer-2026");
  assert.equal(initials("Anne Marie Jensen"), "AJ");
  assert.equal(initials("Ann"), "A");
});

test("a chosen time leaves every other time out: the API's `slots` means any of them (SRCH-02)", () => {
  const q = toQuery(readState({ slot: ["E4A", "F4A"], xslot: ["E1A"] }));
  assert.deepEqual(q.slots, ["E4A", "F4A"]);
  assert.equal(q.exclude_slots.length, 20);
  assert.ok(q.exclude_slots.includes("F2B") && !q.exclude_slots.includes("E4A"));
  assert.equal(toQuery(readState({ q: "ml" })).exclude_slots, undefined);
  assert.equal(searchHref({}, { slot: ["E4A"] }), "/search?slot=E4A"); // the address has only the choice
});

test("the most taken courses are a sort in the address (SRCH-06)", () => {
  assert.equal(toQuery(readState({ sort: "students_per_term", order: "desc" })).sort, "students_per_term");
});

test("the API takes 200 letters of free text; a longer one is cut, never inside a sign (SRCH-01)", () => {
  assert.equal(readState({ q: "a".repeat(500) }).q[0].length, 200);
  assert.equal([...readState({ q: "\u{1F9ED}".repeat(300) }).q[0]].length, 200);
  assert.deepEqual(readState({ q: "ml" }).q, ["ml"]);
});
