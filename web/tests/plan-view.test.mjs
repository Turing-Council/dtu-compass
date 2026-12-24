// What the planner draws from a plan and its course facts (lib/plan-view.ts; PLAN-02, PLAN-06, PLAN-12).
import { test } from "node:test";
import assert from "node:assert/strict";
import { newLocal } from "../lib/plan.ts";
import { itemShares, moveTargets, nextSemesterEnd, offeredIn, seasonSlots, semesterEcts, semesterGroups, summary } from "../lib/plan-view.ts";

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

test("a course: offered in unknown periods means anywhere; slots only for the term's season", () => {
  assert.ok(offeredIn(undefined, "2027-autumn"));
  assert.ok(!offeredIn(course({ periods: ["spring"] }), "2027-autumn"));
  assert.deepEqual(seasonSlots(course({ slots: ["E1A", "F2A", "E1A"] }), "2027-autumn"), ["E1A"]);
  assert.deepEqual(seasonSlots(course({ slots: ["E1A"] }), "2028-jan"), []);
});

test("semesters: autumn with January, spring with June, and their sums; the end of the next one", () => {
  const groups = semesterGroups(["2027-autumn", "2028-jan", "2028-spring", "2028-jun"]);
  assert.deepEqual(groups, [["2027-autumn", "2028-jan"], ["2028-spring", "2028-jun"]]);
  assert.equal(semesterEcts(new Map([["2027-autumn", 25], ["2028-jan", 5], ["2028-spring", 30]]), "2027-autumn"), 30);
  assert.equal(nextSemesterEnd("2028-jun"), "2029-jan");
  assert.equal(nextSemesterEnd("2027-autumn"), "2028-jun");
  assert.deepEqual(moveTargets("2027-autumn", ["2028-jan", "2027-autumn"]), ["2027-autumn", "2028-jan"]);
});
