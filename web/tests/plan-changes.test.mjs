// Edits with their history labels and announcements (lib/plan-changes.ts; PLAN-02, PLAN-10, PLAN-13).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaries } from "../lib/i18n.ts";
import { addCourseChange, applyChange, fixChange, gradeChange, keepChange, moveChange, patch, programmeChange, removeChange, renameChange, statusChange, targetChange, targetOptions } from "../lib/plan-changes.ts";
import { termName } from "../lib/plan-text.ts";

const s = dictionaries.en.plan.client;
const tn = (t) => termName(t, "en");
const first = { item_id: "i1", code: "02450", start_term: "2027-autumn", status: "planned", suggested: true };
const plan = { title: "Mine", programme: null, start_term: "2027-autumn", ects_target: 30, items: [first] };

test("add, move and remove: the edit, the label and what is said", () => {
  const add = addCourseChange(s, tn, "02105", "2028-spring");
  assert.deepEqual(add.edit(plan).items[1], { item_id: "i2", code: "02105", start_term: "2028-spring", status: "planned" });
  assert.equal(add.label, "+ 02105 · Spring 2028");
  assert.equal(add.said, "Added 02105 to Spring 2028.");
  const move = moveChange(s, tn, first, "2028-spring");
  assert.equal(move.edit(plan).items[0].start_term, "2028-spring");
  assert.equal(move.label, "02450 → Spring 2028");
  assert.equal(move.said, "Moved 02450 to Spring 2028.");
  const remove = removeChange(s, first);
  assert.deepEqual(remove.edit(plan).items, []);
  assert.equal(remove.label, "− 02450");
  assert.equal(remove.said, "Removed 02450.");
});

test("status, grade and Keep: a grade lives only on a passed course", () => {
  const passed = patch(plan, "i1", { status: "passed", grade: 12 });
  assert.equal(passed.items[0].grade, 12);
  assert.equal("grade" in statusChange(s, passed.items[0], "enrolled").edit(passed).items[0], false);
  assert.equal("grade" in gradeChange(s, passed.items[0], null).edit(passed).items[0], false);
  assert.equal(statusChange(s, first, "passed").label, `02450: ${s.passed}`);
  assert.equal(gradeChange(s, first, 7).label, `02450: ${s.grade}`);
  assert.equal("suggested" in keepChange(s, first).edit(plan).items[0], false);
  assert.equal(keepChange(s, first).label, `02450: ${s.keep}`);
});

test("name, target and programme", () => {
  assert.equal(renameChange(plan, "  Mine "), null);
  assert.equal(renameChange(plan, "   "), null);
  assert.equal(renameChange(plan, "x".repeat(200)).edit(plan).title.length, 120);
  assert.equal(renameChange(plan, "New").label, "“New”");
  assert.equal(targetChange(22.5).label, "ECTS 22.5");
  assert.deepEqual(targetOptions(22.5, true), [20, 25, 30, 35]);
  assert.ok(targetOptions(40, false).includes(40) && targetOptions(40, false).includes(27.5));
  const programmes = [{ code: "msc-x", name: "Computer Science", intake_from: "2024-autumn" }];
  assert.equal(programmeChange(s, programmes, plan, { programme: "msc-x", start_term: "2027-autumn" }).label, "Computer Science");
  assert.equal(programmeChange(s, programmes, { ...plan, programme: "msc-x" }, { programme: null, start_term: "2027-autumn" }).label, s.prog_noProgramme);
  assert.match(programmeChange(s, programmes, plan, { programme: null, start_term: "2027-autumn" }).label, /2027/);
});

test("a fix applies the check's ops in one step and follows the moved item", () => {
  const issue = { fix_ops: [{ type: "update", item_id: "i1", start_term: "2028-spring" }, { type: "add", code: "02105", start_term: "2027-autumn" }] };
  const info = { "02105": { code: "02105", span: 2 } };
  const fix = fixChange(s, tn, plan, info, issue);
  const next = fix.edit(plan);
  assert.equal(next.items[0].start_term, "2028-spring");
  assert.equal(next.items[1].span_periods, 2);
  assert.equal(fix.what, "move 02450 to Spring 2028 · add 02105 in Autumn 2027");
  assert.equal(fix.label, fix.what);
  assert.equal(fix.said, `Done: ${fix.what}.`);
  assert.equal(fix.moved, "i1");
});

test("applyChange makes one history step and says it only when there is something to say", () => {
  const steps = [];
  const said = [];
  const edit = (p) => p;
  applyChange({ edit, label: "+ 00105", said: "Added" }, (fn, label) => steps.push([fn, label]), (t) => said.push(t));
  applyChange({ edit, label: "ECTS 30" }, (fn, label) => steps.push([fn, label]), (t) => said.push(t));
  assert.deepEqual(steps, [[edit, "+ 00105"], [edit, "ECTS 30"]]);
  assert.deepEqual(said, ["Added"]);
});
