// Edits with their history labels and announcements (lib/plan-changes.ts; PLAN-02, PLAN-10, PLAN-13).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaries } from "../lib/i18n.ts";
import { addCourseChange, changedItem, gradeChange, keepChange, moveChange, movedStatus, moveThesisChange, patch, removeChange, removeThesisChange, statusChange, targetOptions } from "../lib/plan-changes.ts";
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

test("a move says what happened to the status and grade; back in a semester that is over, the course gets back what it had", () => {
  const at = (term, status, grade, id = "i1") => ({ item_id: id, code: "01904", start_term: term, status, ...(grade == null ? {} : { grade }) });
  const of = (...items) => ({ ...plan, items });
  const move = (item, to, versions = [], locale = "en") => moveChange(dictionaries[locale].plan.client, (t) => termName(t, locale), item, to, { inside: (t) => termIn(t, locale), now, versions: versions.map((p) => ({ plan: p })) });
  const old = "2025-autumn";
  const next = "2027-autumn";
  // To a term that has not begun: planned, and what is gone is named.
  assert.equal(move(at(old, "passed", 12), next).said, "01904 moved to autumn 2027. It is planned again, without its grade 12.");
  assert.equal(move(at(old, "failed", 0), next, [], "da").said, "01904 er flyttet til efteråret 2027. Det er planlagt igen, uden karakteren 00.");
  assert.equal(move(at(old, "failed"), next).said, "01904 moved to autumn 2027. It is planned again, no longer “Failed”.");
  assert.equal(move(at("2026-autumn", "enrolled"), next).said, "01904 moved to autumn 2027. It is planned again.");
  assert.equal(move(at("2028-autumn", "planned"), next).said, "01904 moved to autumn 2027");
  // And back: exactly what it was, failed too.
  for (const was of [at(old, "failed", 0), at(old, "failed"), at(old, "passed", 12)]) {
    const there = move(was, next).edit(of(was));
    const back = move(there.items[0], old, [of(was), there]);
    assert.deepEqual(back.edit(there).items[0], was);
  }
  const failed = at(old, "failed", 0);
  const there = move(failed, next).edit(of(failed));
  assert.equal(move(there.items[0], old, [of(failed), there]).said, "01904 moved to autumn 2025. It is “Failed” again, with the grade 00.");
  // Never taken before: it counts as passed, and that is said.
  assert.equal(move(at(next, "planned"), old).said, "01904 moved to autumn 2025. It counts as passed.");
  // Taken out and added again it is still the same course; a second attempt beside the first one is another.
  const again = at(next, "planned", null, "i7");
  assert.equal(move(again, old, [of(failed), of(again)]).edit(of(again)).items[0].status, "failed");
  assert.equal(move(again, "2026-spring", [of(failed, again)]).edit(of(failed, again)).items[1].status, "passed");
  // Between two terms that are over nothing changes.
  assert.equal(move(failed, "2026-spring").said, "01904 moved to spring 2026");
  assert.deepEqual(move(failed, "2026-spring").edit(of(failed)).items[0], { ...failed, start_term: "2026-spring" });
});

test("what changed between two versions of a plan: where the focus goes after Undo and Redo", () => {
  const moved = { ...plan, items: [{ ...first, start_term: "2028-spring" }] };
  assert.deepEqual(changedItem(moved, plan), { id: "i1", term: "2027-autumn", gone: false });
  assert.deepEqual(changedItem({ ...plan, items: [] }, plan), { id: "i1", term: "2027-autumn", gone: false });
  assert.deepEqual(changedItem(plan, { ...plan, items: [] }), { id: "i1", term: "2027-autumn", gone: true });
  assert.deepEqual(changedItem(plan, { ...plan, items: [{ ...first, status: "passed", grade: 7 }] }), { id: "i1", term: "2027-autumn", gone: false });
  const thesis = { start_term: "2028-spring", ects: 30 };
  assert.deepEqual(changedItem(plan, { ...plan, thesis }), { id: "thesis", term: "2028-spring", gone: false });
  assert.deepEqual(changedItem({ ...plan, thesis }, plan), { id: "thesis", term: "2028-spring", gone: true });
  assert.equal(changedItem(plan, { ...plan, title: "Other" }), null);
});
