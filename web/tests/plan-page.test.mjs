// What a semester shows (PLAN-02, PLAN-05, PLAN-06, PLAN-13): which terms, the note under a course, terms inside a sentence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EN, makeI18n } from "../lib/i18n.ts";
import { newLocal } from "../lib/plan.ts";
import { itemNotes } from "../lib/plan-notes.ts";
import { dayNames, programmeText, termIn, termShort } from "../lib/plan-text.ts";
import { degreeTotal, dropTerm, moveRows, planTerms, summary, teachingOver, termStarted } from "../lib/plan-view.ts";

const en = EN.t.plan.client;
const da = makeI18n("da").t.plan.client;
const item = (item_id, code, start_term, more = {}) => ({ item_id, code, start_term, status: "planned", ...more });
const course = (more = {}) => ({ code: "x", title: null, ects: 5, slots: ["E1A"], periods: [], weeks: 13, span: 1, ...more });
const plan = (items, more = {}) => ({ title: "p", start_term: "2026-autumn", ects_target: 30, items, ...more });
const issue = (code, more = {}) => ({ code, severity: "error", item_id: "i1", related: [], codes: ["02805"], term: null, missing_any_of: [], slot: null, exam_slot: null, offered_periods: [], ects: null, target: null, fix_ops: [], ...more });

test("a plan shows as many semesters as its degree takes, each with its three weeks", () => {
  assert.deepEqual(planTerms(plan([]), {}), ["2026-autumn", "2027-jan", "2027-spring", "2027-jun"]);
  assert.deepEqual(planTerms(plan([]), {}, { total: 120 }).slice(-2), ["2028-spring", "2028-jun"]);
  assert.equal(planTerms(plan([]), {}, { total: 180 }).length, 12);
  assert.deepEqual(planTerms(plan([], { start_term: "2027-jan" }), {})[0], "2026-autumn"); // the whole first semester
});

test("a course, the thesis or a semester added by hand makes it longer; August only with a course in it", () => {
  assert.deepEqual(planTerms(plan([item("i1", "A", "2028-autumn")]), {}, { total: 120 }).slice(-2), ["2028-autumn", "2029-jan"]);
  assert.deepEqual(planTerms(plan([], { thesis: { start_term: "2028-autumn", ects: 30 } }), {}, { total: 120 }).slice(-2), ["2028-autumn", "2029-jan"]);
  assert.deepEqual(planTerms(plan([]), {}, { until: "2028-jan" }).slice(-2), ["2027-autumn", "2028-jan"]);
  assert.deepEqual(planTerms(plan([item("i1", "A", "2027-aug")]), {}).slice(-3), ["2027-spring", "2027-jun", "2027-aug"]);
});

test("the size of the degree comes from its rules, else from the kind of programme", () => {
  assert.equal(degreeTotal({ programme: "msc-x" }, { total_ects: 125 }), 125);
  assert.equal(degreeTotal({ programme: "bsc-software-technology" }, null), 180);
  assert.equal(degreeTotal({ programme: "MSc in X" }, null), 120);
  assert.equal(degreeTotal({ programme: null }, null), null);
});

test("our own sum counts the thesis too, while the check is on its way", () => {
  const p = plan([item("i1", "A", "2027-autumn")], { thesis: { start_term: "2027-autumn", ects: 30 } });
  assert.equal(summary(p, newLocal(p, "l", "x", 1), { A: course() }, null).ects.get("2027-autumn"), 35);
});

test("when a term begins and when its teaching is over", () => {
  const dec = new Date(2026, 11, 23);
  assert.deepEqual(["2026-autumn", "2027-jan", "2027-spring"].map((t) => termStarted(t, dec)), [true, false, false]);
  assert.deepEqual(["2026-autumn", "2027-jan", "2026-spring"].map((t) => teachingOver(t, dec)), [true, false, true]);
  assert.equal(teachingOver("2026-autumn", new Date(2026, 10, 30)), false);
  assert.equal(teachingOver("2027-spring", new Date(2027, 4, 14)), false);
});

test("terms and days in words, small inside a Danish sentence", () => {
  assert.equal(termIn("2027-autumn", "en"), "autumn 2027");
  assert.equal(termIn("2028-jan", "en"), "January 2028");
  assert.equal(termIn("2027-autumn", "da"), "efteråret 2027");
  assert.equal(termIn("2028-jan", "da"), "januar 2028");
  assert.deepEqual([termShort("2027-autumn", "en"), termShort("2028-spring", "da"), termShort("2027-autumn", "da")], ["Aut 27", "For 28", "Eft 27"]);
  assert.deepEqual([dayNames("da")[1], dayNames("en")[2], dayNames("en", true)[2], dayNames("da")[2], dayNames("da", true, true)[2]], ["Tir", "Wed", "Wednesday", "Ons", "onsdag"]);
  assert.equal(programmeText("bsc-software-technology"), "BSc software technology");
});

test("the note under a course: a problem first, then how it went, then where it goes on", () => {
  const info = { "02805": course({ slots: ["E5A"] }) };
  const clash = issue("schedule_clash", { related: ["i2"], codes: ["02805", "02561"], term: "2027-autumn", slot: "E5A" });
  const text = (i, issues = [], facts = info, s = en, locale = "en") => itemNotes(i, i.start_term, facts, issues, s, locale).map((n) => n.text);
  const it = (more) => item("i1", "02805", "2027-autumn", more);
  assert.deepEqual(text(it(), [clash]), ["Wed 8–12 is taken twice"]);
  assert.deepEqual(text(it(), [clash], info, da, "da"), ["Ons 8–12 er optaget to gange"]);
  assert.deepEqual(text(it({ status: "passed", grade: 2 })), ["Passed, 02"]);
  assert.deepEqual(text(it({ status: "failed", grade: 0 })), ["Failed, 00"]);
  assert.deepEqual(text(it(), [issue("duplicate_course", { severity: "warning" }), clash]), ["Wed 8–12 is taken twice"]); // the problem, not the warning
  assert.deepEqual(text(it(), [issue("recommended_prereq_missing", { severity: "warning", missing_any_of: ["02110"] })]), []); // a tip stands in the checks only
  assert.deepEqual(text(it(), [], { "02805": course({ slots: [] }) }), ["No time yet, so we can’t check for clashes"]);
});

test("a course over two semesters says so in both, and its clash only where it is", () => {
  const long = { "02805": course({ slots: ["E5A", "F5A"], span: 2, weeks: 26 }) };
  const it = item("i1", "02805", "2027-autumn");
  const clash = issue("schedule_clash", { term: "2028-spring", slot: "F5A" });
  assert.deepEqual(itemNotes(it, "2027-autumn", long, [clash], en, "en").map((n) => n.text), ["Goes on in spring 2028"]);
  assert.deepEqual(itemNotes(it, "2028-spring", long, [clash], en, "en").map((n) => n.text), ["Wed 8–12 is taken twice", "Started in autumn 2027"]);
});

test("Move to: every semester with why not, and the next one after them in which the course runs", () => {
  const terms = planTerms(plan([]), {}, { total: 120 });
  const rows = (start, periods) => moveRows(start, periods && { periods }, terms, new Date(2026, 11, 24)).map((r) => `${r.term} ${r.state}`);
  assert.deepEqual(rows("2027-autumn", ["autumn"]), ["2026-autumn over", "2027-spring no", "2027-autumn here", "2028-spring no", "2028-autumn adds"]);
  assert.deepEqual(rows("2027-jan", ["jan"]), ["2027-jan here", "2028-jan free", "2029-jan adds"]);
  assert.deepEqual(rows("2028-spring", undefined), ["2026-autumn over", "2027-spring free", "2027-autumn free", "2028-spring here", "2028-autumn adds"]); // the thesis
  assert.deepEqual(rows("2027-autumn", ["autumn", "jan"]).filter((r) => r.includes("jan")), ["2027-jan free", "2028-jan free"]);
  assert.equal(moveRows("2027-autumn", undefined, planTerms(plan([]), {}, { total: 240 }), new Date(2026, 11, 24)).some((r) => r.state === "adds"), false); // eight at most
});

test("a drop lands in the period the course runs in", () => {
  const terms = planTerms(plan([]), {}, { total: 120 });
  assert.equal(dropTerm("2027-jan", "2027-autumn", { periods: ["autumn"] }, terms), "2026-autumn");
  assert.equal(dropTerm("2027-autumn", "2027-jan", { periods: ["jan"] }, terms), "2028-jan");
  assert.equal(dropTerm("2027-spring", "2027-autumn", { periods: ["autumn"] }, terms), null);
  assert.equal(dropTerm("2027-spring", "2027-autumn", undefined, terms), "2027-spring");
});

test("without a degree the chosen length counts, also one semester", () => {
  assert.deepEqual(planTerms(plan([]), {}, { until: "2027-jan" }), ["2026-autumn", "2027-jan"]);
  assert.deepEqual(planTerms(plan([item("i1", "A", "2027-spring")]), {}, { until: "2027-jan" }).at(-1), "2027-jun");
});

test("terms always begin with a whole semester, also when a 3-week course or the thesis lies before the start", () => {
  const first = (items, more) => planTerms(plan(items, more), {}).slice(0, 2);
  assert.deepEqual(first([item("i1", "A", "2028-jan")], { start_term: "2028-spring" }), ["2027-autumn", "2028-jan"]);
  assert.deepEqual(first([item("i1", "A", "2026-jun")]), ["2026-spring", "2026-jun"]);
  assert.deepEqual(first([item("i1", "A", "2026-aug")], { start_term: "2027-jan" }), ["2026-spring", "2026-jun"]);
  assert.deepEqual(first([], { thesis: { start_term: "2026-spring", ects: 30 } }), ["2026-spring", "2026-jun"]);
  // The degree still counts from the start of the plan.
  assert.equal(planTerms(plan([item("i1", "A", "2026-jan")]), {}, { total: 120 }).at(-1), "2028-jun");
});
