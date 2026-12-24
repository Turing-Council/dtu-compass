// Edits with their history labels and announcements (lib/plan-changes.ts; PLAN-02, PLAN-10, PLAN-13).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaries } from "../lib/i18n.ts";
import { addCourseChange, gradeChange, keepChange, moveChange, movedStatus, moveThesisChange, patch, removeChange, removeThesisChange, statusChange, targetOptions } from "../lib/plan-changes.ts";
import { termIn, termName } from "../lib/plan-text.ts";

const s = dictionaries.en.plan.client;
const tn = (t) => termName(t, "en");
const inside = (t) => termIn(t, "en");
const now = new Date(2026, 11, 24);
const first = { item_id: "i1", code: "02450", start_term: "2027-autumn", status: "planned", suggested: true };
const plan = { title: "Mine", programme: null, start_term: "2027-autumn", ects_target: 30, items: [first] };

test("add, move and remove: the edit, the label and what is said", () => {
  const add = addCourseChange(s, tn, "02105", "2028-spring");
  assert.deepEqual(add.edit(plan).items[1], { item_id: "i2", code: "02105", start_term: "2028-spring", status: "planned" });
  assert.equal(add.label, "+ 02105 · Spring 2028");
  assert.equal(add.said, "02105 added to Spring 2028");
  const move = moveChange(s, tn, first, "2028-spring", { inside, now });
  assert.equal(move.edit(plan).items[0].start_term, "2028-spring");
  assert.equal(move.label, "02450 → Spring 2028");
  assert.equal(move.said, "02450 moved to spring 2028");
  const remove = removeChange(s, first, inside);
  assert.deepEqual(remove.edit(plan).items, []);
  assert.equal(remove.label, "− 02450");
  assert.equal(remove.said, "02450 removed from autumn 2027");
});

test("status, grade and Keep: a grade stays only while it fits the status", () => {
  const passed = patch(plan, "i1", { status: "passed", grade: 12 });
  assert.equal(passed.items[0].grade, 12);
  assert.equal("grade" in statusChange(s, passed.items[0], "enrolled").edit(passed).items[0], false);
  assert.equal("grade" in gradeChange(s, passed.items[0], null).edit(passed).items[0], false);
  assert.equal(statusChange(s, first, "passed").label, `02450: ${s.passed}`);
  assert.equal(gradeChange(s, first, 7).label, `02450: ${s.m_grade}`);
  const failed = gradeChange(s, passed.items[0], 0).edit(passed).items[0];
  assert.deepEqual([failed.status, failed.grade], ["failed", 0]); // 00 is not passed
  assert.deepEqual(gradeChange(s, first, 7).edit(plan).items[0].status, "passed");
  assert.equal(gradeChange(s, first, null).edit({ ...plan, items: [failed] }).items[0].status, "failed"); // "No grade" keeps how it went
  assert.equal("suggested" in keepChange(s, first).edit(plan).items[0], false);
  assert.equal(keepChange(s, first).label, `02450: ${s.keep}`);
});

test("a move into a semester that is over makes a course passed, into a later one planned again without its grade", () => {
  assert.deepEqual(["planned", "enrolled", "passed", "failed"].map((x) => movedStatus(x, "2026-spring", now)), ["passed", "passed", "passed", "failed"]);
  assert.deepEqual(["planned", "enrolled", "passed", "failed"].map((x) => movedStatus(x, "2027-autumn", now)), ["planned", "planned", "planned", "planned"]);
  assert.equal(movedStatus("enrolled", "2026-autumn", new Date(2026, 9, 1)), "enrolled"); // running now: nothing changes by itself
  const was = { ...plan, items: [{ ...first, status: "passed", grade: 10 }] };
  assert.deepEqual(moveChange(s, tn, was.items[0], "2028-spring", { now }).edit(was).items[0], { ...first, start_term: "2028-spring", status: "planned" });
  assert.equal(moveChange(s, tn, { ...first, item_id: "gone" }, "2028-spring", { now }).edit(plan), plan); // removed meanwhile: nothing happens
});

test("the thesis moves and goes as one thing", () => {
  const with30 = { ...plan, thesis: { start_term: "2028-spring", ects: 30 } };
  assert.deepEqual(moveThesisChange(s, tn, "2028-autumn", inside).edit(with30).thesis, { start_term: "2028-autumn", ects: 30 });
  assert.equal(moveThesisChange(s, tn, "2028-autumn", inside).said, "Thesis moved to autumn 2028");
  assert.equal(removeThesisChange(s, "2028-spring", inside).edit(with30).thesis, null);
  assert.equal(moveThesisChange(s, tn, "2028-autumn").edit(plan), plan);
});

test("ECTS targets to choose from: an account plan keeps to steps of 5, a plan of this browser may keep an odd one", () => {
  assert.deepEqual(targetOptions(22.5, true), [20, 25, 30, 35]);
  assert.ok(targetOptions(40, false).includes(40) && targetOptions(40, false).includes(27.5));
});
