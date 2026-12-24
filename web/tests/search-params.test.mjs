import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaries } from "../lib/i18n.ts";
import { activeFilters, readKnownState, readState, searchHref, sortChange, sortHref, sortOf, SORTS, toFilter, toQuery, without } from "../lib/search-params.ts";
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
    limit: 24,
    include: ["facet_counts", "grade_counts"],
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

const KNOWN = {
  levels: ["BSc", "MSc"],
  languages: ["English"],
  periods: ["autumn"],
  departments: [{ code: "01" }, { code: "02" }],
  exam_forms: ["Written"],
  grading_scales: ["7-step"],
  slots: ["E1A"],
  campuses: ["Lyngby"],
  aids: ["No aid"],
  examiners: ["Internal"],
  durations_weeks: [3, 13],
  study_lines: [{ code: "msc-x" }],
};

test("filters keep the order they were chosen in, the address decides", () => {
  assert.deepEqual(activeFilters(readState({ workload_max: "3", period: "spring", q: "ml", level: "MSc" })), [
    ["workload_max", "3"],
    ["period", "spring"],
    ["level", "MSc"],
  ]);
  assert.equal(searchHref(readState({ period: "spring", level: "MSc", q: "ml" })), "/search?q=ml&period=spring&level=MSc");
});

test("the end of a scale is no filter; a negative grade is one", () => {
  assert.deepEqual(readState({ avg_grade_min: "-3", avg_grade_max: "12", pass_pct_min: "0", rating_min: "1", ects_min: "2.5", ects_max: "30", workload_max: "5" }), {});
  assert.deepEqual(readState({ avg_grade_min: "-2", avg_grade_max: "4", pass_pct_min: "80" }), { avg_grade_min: ["-2"], avg_grade_max: ["4"], pass_pct_min: ["80"] });
  assert.deepEqual(toFilter(readState({ avg_grade_min: "-2", weeks: ["3", "13"], line: "msc-x", aids: "No aid", examiner: "Internal" })), {
    avg_grade_min: -2,
    durations: [3, 13],
    study_lines: ["msc-x"],
    aids: ["No aid"],
    examiners: ["Internal"],
  });
});

test("a filter the catalogue does not know is left out and counted, the rest is used", () => {
  const read = readKnownState({ q: "ml", period: "spring", level: ["bsc", "xyz"], dept: "99", ects_min: "abc", xday: "funday", sort: "nope" }, KNOWN);
  assert.deepEqual(read, { state: { q: ["ml"], period: ["spring"], level: ["BSc"] }, bad: 4 }); // spring and BSc are real, whatever the case
  // Real, but not in this year's catalogue: not a mistake (old /browse links name July and the evening).
  assert.equal(readKnownState({ period: "jul", slot: "E7", xslot: "F3B" }, KNOWN).bad, 0);
  assert.equal(readKnownState({ rating_min: "9", workload_max: "-1" }, KNOWN).bad, 2);
});

test("the sort starts at Best match with words and Most taken without; the address holds only another one", () => {
  const words = readState({ q: "ml" });
  assert.deepEqual(sortOf(words), { key: "relevance", reversed: false });
  assert.deepEqual(sortOf({}), { key: "students_per_term", reversed: false });
  assert.deepEqual(sortOf(readState({ sort: "relevance" })), { key: "students_per_term", reversed: false }); // Best match needs words
  assert.deepEqual(toQuery({}), { limit: 24, include: ["facet_counts", "grade_counts"], sort: "students_per_term", order: "desc" });
  assert.deepEqual(sortChange(words, "relevance"), { sort: [], order: [] });
  assert.deepEqual(sortChange({}, "students_per_term"), { sort: [], order: [] });
  assert.deepEqual(sortChange({}, "students_per_term", true), { sort: ["students_per_term"], order: [] });
  for (const [key, first] of [["rating", "desc"], ["avg_grade", "desc"], ["fail_pct", "asc"], ["title", "asc"], ["ects", "asc"], ["best_value", null]]) {
    for (const reversed of first ? [false, true] : [false]) {
      const state = { ...words, ...sortChange(words, key, reversed) };
      assert.deepEqual(sortOf(state), { key, reversed });
      assert.equal(toQuery(state).order === "desc", first !== null && (first === "desc") !== reversed, `${key} ${reversed}`);
    }
  }
  // An old link without an order keeps the one it had: ascending.
  assert.deepEqual(sortOf(readState({ sort: "rating" })), { key: "rating", reversed: true });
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

test("with one of the two seasons chosen, the chosen and the left-out times are of that season only: 02601 is Friday morning in autumn and Thursday afternoon in spring (SRCH-02)", () => {
  const friday = { slot: ["E4B", "F4B"] };
  const autumn = toQuery(readState({ ...friday, period: "autumn" }));
  assert.deepEqual(autumn.slots, ["E4B"]);
  assert.equal(autumn.exclude_slots.length, 10);
  assert.ok(autumn.exclude_slots.every((s) => s[0] === "E") && !autumn.exclude_slots.includes("E4B"));
  const spring = toQuery(readState({ ...friday, period: ["jan", "spring"], xslot: "E1A" }));
  assert.deepEqual(spring.slots, ["F4B"]);
  assert.ok(spring.exclude_slots.includes("E1A")); // a time left out by hand stays
  assert.equal(spring.exclude_slots.length, 11);
  for (const period of [["autumn", "spring"], ["jan"]]) assert.equal(toQuery(readState({ ...friday, period })).exclude_slots.length, 20);
  // An old link: a time of the other season only. It still finds what it says, and nothing more.
  assert.deepEqual(toQuery(readState({ slot: "F4B", period: "autumn" })).slots, ["F4B"]);
  assert.deepEqual(readState({ ...friday, period: "autumn" }).slot, ["E4B", "F4B"]); // the address keeps the choice
});

test("the form without scripts sends a choice of two values as one, and it is read as two (SRCH-02)", () => {
  assert.deepEqual(readState({ period: ["autumn", "jul,aug"], weeks: "16,26", dept: "01,02" }), { period: ["autumn", "jul", "aug"], weeks: ["16", "26"], dept: ["01", "02"] });
  assert.deepEqual(readState({ campus: "a,b", q: "a,b" }), { campus: ["a,b"], q: ["a,b"] }); // only where a choice has two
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

test("every order has two names in each language, and its address keeps the words and filters (SRCH-06)", () => {
  for (const key of Object.keys(SORTS)) for (const t of Object.values(dictionaries)) assert.equal(t.sorting.names[key]?.length, 2, key);
  const state = readState({ q: "ml", level: "BSc", cursor: "abc" });
  assert.equal(sortHref(state, "fail_pct"), "/search?q=ml&level=BSc&sort=fail_pct");
  assert.equal(sortHref(state, "fail_pct", true), "/search?q=ml&level=BSc&sort=fail_pct&order=desc");
  assert.equal(sortHref({}, "avg_grade"), "/search?sort=avg_grade&order=desc");
  assert.equal(sortHref({}, "students_per_term"), "/search"); // the order without words
});

test("the API takes 200 letters of free text; a longer one is cut, never inside a sign (SRCH-01)", () => {
  assert.equal(readState({ q: "a".repeat(500) }).q[0].length, 200);
  assert.equal([...readState({ q: "\u{1F9ED}".repeat(300) }).q[0]].length, 200);
  assert.deepEqual(readState({ q: "ml" }).q, ["ml"]);
});
