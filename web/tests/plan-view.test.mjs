// What the planner draws from a plan and its course facts (lib/plan-view.ts; PLAN-02, PLAN-06, PLAN-12).
import { test } from "node:test";
import assert from "node:assert/strict";
import { newLocal } from "../lib/plan.ts";
import { cardFacts, itemShares, laterTerms, moveTargets, nextSemesterEnd, offeredIn, pastSemesters, seasonSlots, semesterEcts, semesterGroups, sheetTerms, summary } from "../lib/plan-view.ts";

const item = (item_id, code, start_term, more = {}) => ({ item_id, code, start_term, status: "planned", ...more });
const course = (more = {}) => ({ code: "x", title: null, ects: 5, slots: [], periods: [], weeks: 13, span: 1, ...more });
const plan = (items) => ({ title: "p", start_term: "2027-autumn", ects_target: 30, items });

test("ECTS are split by weeks over the terms; a failed course gives none", () => {
  const info = { A: course({ ects: 10, weeks: 16, span: 2 }) };
  assert.deepEqual([...itemShares(item("i1", "A", "2027-autumn"), info)], [["2027-autumn", 8.125], ["2028-jan", 1.875]]);
  assert.equal(itemShares(item("i1", "A", "2027-autumn", { status: "failed" }), info).size, 0);
});

test("sums come from the check when there is one, else from the course facts", () => {
  const p = plan([item("i1", "A", "2027-autumn")]);
  const local = newLocal(p, "l", "Created", 1);
  const own = summary(p, local, { A: course() }, null);
  assert.deepEqual([own.total, own.semesters, own.goal], [5, 2, 60]);
  const checked = summary(p, local, {}, { issues: [], ects: [{ term: "2027-autumn", ects: 7.5 }], truncated: false, requirements: null });
  assert.equal(checked.total, 7.5);
});

test("semesters: autumn with January, spring with June; their sums and which are over", () => {
  const groups = semesterGroups(["2027-autumn", "2028-jan", "2028-spring", "2028-jun"]);
  assert.deepEqual(groups, [["2027-autumn", "2028-jan"], ["2028-spring", "2028-jun"]]);
  assert.equal(semesterEcts(new Map([["2027-autumn", 25], ["2028-jan", 5], ["2028-spring", 30]]), "2027-autumn"), 30);
  assert.deepEqual(pastSemesters(groups, "2028-spring"), ["2027-autumn"]);
  assert.deepEqual(pastSemesters(groups, "2028-jan"), []);
});

test("terms to move to: the ones after the last, July and August only with the summer switch", () => {
  assert.deepEqual(laterTerms("2028-jun"), ["2028-autumn", "2029-jan", "2029-spring", "2029-jun"]);
  assert.equal(laterTerms("2028-jun", true).length, 6);
  assert.equal(nextSemesterEnd("2028-jun"), "2029-jan");
  assert.equal(nextSemesterEnd("2027-autumn"), "2028-jun");
  assert.deepEqual(moveTargets("2027-autumn", ["2028-jan", "2027-autumn"]), ["2027-autumn", "2028-jan"]);
  const all = ["a", "b", "c", "d", "e", "f"];
  assert.deepEqual(sheetTerms(all, "c"), { earlier: ["a"], near: ["b", "c", "d", "e"], later: ["f"] });
  assert.deepEqual(sheetTerms(all, "a"), { earlier: [], near: ["a", "b", "c"], later: ["d", "e", "f"] });
});

test("a course: offered in unknown periods means anywhere; slots only for the term's season", () => {
  assert.ok(offeredIn(undefined, "2027-autumn"));
  assert.ok(!offeredIn(course({ periods: ["spring"] }), "2027-autumn"));
  assert.deepEqual(seasonSlots(course({ slots: ["E1A", "F2A", "E1A"] }), "2027-autumn"), ["E1A"]);
  assert.deepEqual(seasonSlots(course({ slots: ["E1A"] }), "2028-jan"), []);
});

test("a card's facts: its part, share, slots and the worst finding", () => {
  const info = { A: course({ ects: 10, span: 2, weeks: 26, slots: ["E1A", "F1B"] }) };
  const clash = { code: "exam_clash", severity: "error", exam_slot: "E2A", slot: null };
  const facts = cardFacts(item("i1", "A", "2027-autumn"), "2028-spring", info, [{ code: "note", severity: "info" }, clash]);
  assert.deepEqual([facts.part, facts.spanned.length, facts.share, facts.whole], [1, 2, 5, 10]);
  assert.deepEqual(facts.slots, ["F1B"]);
  assert.deepEqual([facts.clash, facts.clashSlot, facts.worst, facts.issues.length], [true, "E2A", "error", 1]);
  assert.equal(cardFacts(item("i1", "B", "2027-autumn"), "2027-autumn", {}, []).worst, null);
});
