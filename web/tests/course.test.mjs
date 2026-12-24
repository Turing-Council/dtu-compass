// What the course page says about a course (lib/course.ts; CRS-02 to CRS-07).
import assert from "node:assert/strict";
import { test } from "node:test";
import { afterCourse, answersOf, averageAnswer, averageScale, beforeCourse, bigLine, courseWeeks, firstOwnTerm, gradeList, isNewCourse, joined, needs, peopleGraded, resultsOf, splitCodes, teachingText, termSpan, textLines, timeParts } from "../lib/course.ts";
import { textLang } from "../lib/text-lang.ts";
import { dictionaries } from "../lib/i18n.ts";

const EN = dictionaries.en.coursePage;
const DA = dictionaries.da.coursePage;
const words = (d) => ({ ...d.coursePage.teachingWords, periodsIn: d.parts.periodsIn });
const span = { ...EN.span, periodsIn: dictionaries.en.parts.periodsIn };
const counts = (o) => ({ "12": 0, "10": 0, "7": 0, "4": 0, "02": 0, "00": 0, "-3": 0, passed: 0, failed: 0, absent: 0, ...o });
const term = (t, o = {}) => ({ term: t, grade_state: "ok", grades_hidden: false, grade_counts: null, inherited_from_code: null, answer_counts: { learning: null, motivation: null, feedback: null, workload: null }, ...o });

test("the big line says workload, grades, pass and rating in that order, and nothing for normal or a small sample", () => {
  assert.deepEqual(bigLine({ workload: "high", avg_grade: "low", pass_pct: "low", rating: "normal" }), ["heavier", "lowerGrades", "fewerPass"]);
  assert.deepEqual(bigLine({ workload: "low", avg_grade: "high", pass_pct: "high", rating: "high" }), ["lighter", "higherGrades", "morePass", "betterRated"]);
  assert.deepEqual(bigLine({ workload: "small_sample", avg_grade: "normal", pass_pct: null, rating: null }), []);
});

test("results of some terms: failed grades count as failed, pass or fail terms are added, absent stays apart", () => {
  const r = resultsOf([term("2024-spring", { grade_counts: counts({ "12": 3, "02": 1, "00": 2, "-3": 1, absent: 4 }) }), term("2024-autumn", { grade_counts: counts({ passed: 10, failed: 2, absent: 1 }) }), term("2025-spring")]);
  assert.deepEqual({ graded: r.graded, passed: r.passed, failed: r.failed, absent: r.absent, signUps: r.signUps }, { graded: 7, passed: 14, failed: 5, absent: 5, signUps: 24 });
  assert.equal(resultsOf([]).counts, null);
});

test("answers are summed over terms; without answers there is no average", () => {
  const terms = [term("a", { answer_counts: { workload: [1, 1, 2, 3, 3] } }), term("b", { answer_counts: { workload: [0, 0, 1, 0, 0] } }), term("c", { answer_counts: { workload: null } })];
  const all = answersOf(terms, "workload");
  assert.deepEqual(all, [1, 1, 3, 3, 3]);
  assert.deepEqual(timeParts(all).map((p) => p.count), [2, 3, 6]);
  assert.equal(averageAnswer([0, 0, 1, 1, 0]), 3.5);
  assert.equal(averageAnswer([0, 0, 0, 0, 0]), null);
  assert.equal(averageAnswer(null), null);
});

test("the time some terms cover, in words", () => {
  assert.equal(termSpan([term("2025-autumn")], span), "autumn 2025");
  assert.equal(termSpan([term("2026-spring"), term("2020-autumn")], span), "2020 to 2026");
  assert.equal(termSpan([term("2026-spring"), term("2020-autumn")], span, true), "from 2020 to 2026");
  assert.equal(termSpan([term("2025-jan"), term("2025-autumn")], span), "2025");
  assert.equal(termSpan([], span), "");
});

test("the first term with the course's own code, only when all older codes come before it", () => {
  const old = (t) => term(t, { inherited_from_code: "02450" });
  assert.equal(firstOwnTerm([old("2025-spring"), old("2025-autumn"), term("2026-spring")]), "2026-spring");
  assert.equal(firstOwnTerm([term("2025-spring"), old("2025-autumn"), term("2026-spring")]), null);
  assert.equal(firstOwnTerm([term("2025-spring")]), null);
  assert.equal(firstOwnTerm([old("2025-spring")]), null);
});

test("a few grades are written out, best first", () => {
  assert.equal(gradeList(counts({ "12": 3, "10": 2 }), { got: EN.got, and: "and" }, "en"), "3 students got 12 and 2 students got 10");
  assert.equal(gradeList(counts({ "12": 1, "00": 1, "-3": 1 }), { got: EN.got, and: "and" }, "en"), "1 student got 12, 1 student got 00 and 1 student got −3");
  assert.equal(joined([], "and"), "");
});

test("groups with a choice are 'one of these'; single courses stand together; doubles are said once (02369)", () => {
  assert.deepEqual(needs([{ any_of: ["02312", "02314"] }, { any_of: ["02327"] }, { any_of: ["02324", "02327"] }, { any_of: ["02362"] }, { any_of: ["02314", "02312"] }]), [
    { need: "one", codes: ["02312", "02314"] },
    { need: "all", codes: ["02327", "02362"] },
    { need: "one", codes: ["02324", "02327"] },
  ]);
  assert.deepEqual(needs([{ any_of: ["01001", "01001"] }]), [{ need: "this", codes: ["01001"] }]);
  assert.deepEqual(needs([{ any_of: [] }]), []);
});

test("required and recommended stand apart; DTU's sentence is put together again", () => {
  const b = beforeCourse({
    prerequisites: [{ kind: "mandatory", any_of: ["01001"] }, { kind: "academic", any_of: ["02402", "02403"] }],
    prerequisite_hints: [{ kind: "recommended", text_untrusted: "02402 , or similar" }, { kind: "recommended", text_untrusted: "Basic  skills" }, { kind: "recommended", text_untrusted: "Basic skills" }],
  });
  assert.deepEqual(b.required, [{ need: "this", codes: ["01001"] }]);
  assert.deepEqual(b.recommended, [{ need: "one", codes: ["02402", "02403"] }]);
  assert.equal(b.words, "02402 , or similar, Basic skills");
  assert.equal(b.free, false);
  assert.deepEqual(b.codes, ["01001", "02402", "02403"]); // courses, not groups
  assert.deepEqual(beforeCourse({}), { required: [], requiredWords: "", recommended: [], words: "", codes: [], free: true });
});

test("DTU's own words can be required too: then nobody can sign up without them (12831, 62I01)", () => {
  const b = beforeCourse({
    prerequisites: [{ kind: "recommended", any_of: ["11821"] }, { kind: "recommended", any_of: ["12821"] }],
    prerequisite_hints: [{ kind: "mandatory", text_untrusted: "A safety course" }, { kind: "academic", text_untrusted: "Basic geology" }],
  });
  assert.equal(b.requiredWords, "A safety course");
  assert.equal(b.words, "Basic geology");
  assert.equal(b.free, false);
  assert.deepEqual(b.codes, ["11821", "12821"]);
});

test("the courses it opens, by what DTU says about them; required wins, and each stands once (25203)", () => {
  const u = (code, kind) => ({ code, kind });
  assert.deepEqual(afterCourse({ unlocks: [u("1", "recommended"), u("2", "mandatory"), u("3", "academic"), u("1", "mandatory"), u("3", "recommended")] }), { required: ["2", "1"], recommended: ["3"] });
  assert.deepEqual(afterCourse({}), { required: [], recommended: [] });
});

test("a new course has never run: not under an older code, not in an earlier year, and it has not ended", () => {
  const c = { discontinued: false, previous_codes: [], available_years: ["2026-2027"], stats: { grade: { state: "no_data" }, history: [] } };
  assert.equal(isNewCourse(c), true);
  assert.equal(isNewCourse({ ...c, previous_codes: ["11080"] }), false); // 41936
  assert.equal(isNewCourse({ ...c, discontinued: true }), false);
  assert.equal(isNewCourse({ ...c, available_years: ["2026-2027", "2020-2021"] }), false);
  assert.equal(isNewCourse({ ...c, stats: { grade: { state: "hidden" }, history: [] } }), false);
  assert.equal(isNewCourse({ ...c, stats: { grade: { state: "no_data" }, history: [{ term: "2025-autumn" }] } }), false);
});

test("a text by DTU carries its language only when the page has the other one", () => {
  const en = "<p>Simple methods for tables of <b>collected</b> data</p>";
  const da = "<p>Der undervises i dansk ret</p>";
  assert.equal(textLang(en, "da"), "en");
  assert.equal(textLang(en, "en"), undefined);
  assert.equal(textLang(da, "en"), "da");
  assert.equal(textLang(da, "da"), undefined);
  assert.equal(textLang("Se dansk version", "en"), "da"); // 25204
  assert.equal(textLang("Python programming", "da"), "en"); // nothing to tell by: we read DTU's English pages
});

test("codes in a text become links", () => {
  assert.deepEqual(splitCodes("Same as 02450."), ["Same as ", "02450", "."]);
  assert.deepEqual(splitCodes("In 2024, 100000 people"), ["In 2024, 100000 people"]);
});

const course = (o) => ({ slots: [], schedule_groups: [], offered_periods: [], span_periods: 1, duration_weeks: 13, discontinued: false, academic_year: "2026-2027", campus: "Lyngby", ...o });

test("when and where a course is taught, in one or two sentences", () => {
  const say = (o, d = dictionaries.en) => teachingText(course(o), words(d));
  assert.equal(say({ slots: ["F4A"], offered_periods: ["spring"] }), "Tuesday 13–17, slot F4A. 13 weeks, February to May, Lyngby campus.");
  assert.equal(say({ slots: ["F4A"], offered_periods: ["spring"] }, dictionaries.da), "Tirsdag 13–17, modul F4A. 13 uger, februar til maj, Lyngby.");
  assert.equal(say({ slots: ["E3A", "F4A"], offered_periods: ["autumn", "spring"] }), "13 weeks, autumn or spring, Lyngby campus.");
  assert.equal(say({ slots: ["E4A", "F4A"], offered_periods: ["autumn", "spring"] }), "Tuesday 13–17, slot E4A or F4A. 13 weeks, autumn or spring, Lyngby campus.");
  assert.equal(say({ offered_periods: ["jan"], duration_weeks: 3 }), "January, full days for 3 weeks, Lyngby campus.");
  assert.equal(say({ offered_periods: ["autumn"] }), "No fixed time. 13 weeks, September to December, Lyngby campus.");
  assert.equal(say({ slots: ["E3A", "E2B"], offered_periods: ["autumn"], duration_weeks: null }), "Tuesday 8–12 and Thursday 8–12, slots E3A and E2B. September to December, Lyngby campus.");
  assert.equal(say({ slots: ["E5A", "E5B"], offered_periods: ["autumn"] }), "Wednesday 8–17, slots E5A and E5B. 13 weeks, September to December, Lyngby campus.");
  // Over autumn and spring: both slots, not one of them.
  assert.equal(say({ slots: ["E2A", "F2A"], offered_periods: ["autumn"], span_periods: 2, duration_weeks: 26 }), "Monday 13–17, slots E2A and F2A. 26 weeks, September to May, Lyngby campus.");
  assert.equal(say({ duration_weeks: null, campus: null }), "DTU has not said when it runs.");
});

test("a course that is no longer offered says when it last ran", () => {
  assert.equal(
    teachingText(course({ slots: ["E4A", "F4A"], offered_periods: ["autumn", "spring"], discontinued: true, academic_year: "2024-2025" }), words(dictionaries.en)),
    "Last taught in spring 2025. Tuesday 13–17, slot E4A or F4A, Lyngby campus.",
  );
  const full = ["E1A", "E2A", "E2B", "E3A", "E4A"];
  assert.equal(teachingText(course({ slots: full, offered_periods: ["autumn"], discontinued: true, academic_year: "2020-2021" }), words(dictionaries.en)), "Last taught in autumn 2020, Lyngby campus.");
});

test("one week for the same times in autumn and spring, one per season or schedule otherwise", () => {
  const same = courseWeeks(course({ slots: ["E4A", "F4A"] }));
  assert.equal(same.length, 1);
  assert.deepEqual(same[0].cells, [{ day: 1, half: 1, codes: ["E4A", "F4A"] }]);
  const two = courseWeeks(course({ slots: ["E3A", "F4A"] }));
  assert.deepEqual(two.map((w) => w.season), ["E", "F"]);
  const options = courseWeeks(course({ slots: ["E1A", "E2A"], schedule_groups: [["E1A"], ["E2A"]] }));
  assert.deepEqual(options.map((w) => w.option), [[1, 2], [2, 2]]);
  assert.deepEqual(courseWeeks(course({})), []);
});

test("the scale of the averages holds them all and what is usual, with lines that keep away from it", () => {
  const { at, lines } = averageScale([5.4, 4.9], 8.3);
  assert.deepEqual(lines, [4, 6]);
  for (const v of [5.4, 4.9, 8.3]) assert.ok(at(v) > 0 && at(v) < 1);
  assert.ok(at(8.3) > at(5.4));
  const high = averageScale([11.8], 8.3);
  assert.ok(high.at(11.8) < 1 && high.at(8.3) > 0);
});

test("both languages have the same texts on the course page", () => {
  const keys = (o, at = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" && !Array.isArray(v) ? keys(v, `${at}${k}.`) : [`${at}${k}`]));
  assert.deepEqual(keys(DA).sort(), keys(EN).sort());
});

test("how many lines a text of DTU's takes, without its tags", () => {
  assert.equal(textLines("", 80), 0);
  assert.equal(textLines("<p>Short.</p><p></p><p>Also&nbsp;short.</p>", 80), 2);
  assert.equal(textLines(`<ul><li>${"a".repeat(170)}</li><li>b<br/>c</li></ul>`, 80), 5);
});

test("who stayed away is not among the people an average is about; without the counts it is everyone with a result", () => {
  assert.equal(peopleGraded([term("2025-spring", { grade_counts: counts({ "12": 3, absent: 4 }) })], 7), 3); // 7 signed up, 3 got a grade: under 5
  assert.equal(peopleGraded([term("2025-spring", { grade_counts: counts({ passed: 6, failed: 1, absent: 1 }) })], 8), 7);
  assert.equal(peopleGraded([term("2025-spring")], 12), 12);
  assert.equal(peopleGraded([], null), null);
});
