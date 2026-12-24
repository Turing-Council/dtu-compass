// The planner's wording (lib/plan-text.ts; PLAN-05, UX-04).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaries } from "../lib/i18n.ts";
import { ectsText, fill, fixText, gradeText, issueText, planFileName, planNotes, plural, termName } from "../lib/plan-text.ts";

const s = dictionaries.en.plan.client;
const da = dictionaries.da.plan.client;
const issue = (code, more = {}) => ({ code, severity: "error", item_id: "i1", related: [], codes: ["02450"], term: null, missing_any_of: [], slot: null, exam_slot: null, offered_periods: [], ects: null, target: null, fix_ops: [], ...more });
const flags = (more = {}) => ({ unreadable: false, saveFailed: false, frozen: false, newer: false, addFailed: false, ...more });

test("fill and plural put values in; unknown keys stay", () => {
  assert.equal(fill("{a} and {b}", { a: 1 }), "1 and {b}");
  assert.equal(plural(s, "courses", 1), fill(s.courses1, { n: 1 }));
  assert.equal(plural(s, "courses", 3), fill(s.coursesN, { n: 3 }));
});

test("terms, ECTS and grades in both languages", () => {
  assert.equal(termName("2027-autumn", "en"), "Autumn 2027");
  assert.equal(termName("2028-jan", "da"), "Januar 2028");
  assert.equal(ectsText(7.5, "da"), "7,5");
  assert.equal(ectsText(30, "en"), "30");
  assert.deepEqual([12, 2, 0, -3].map(gradeText), ["12", "02", "00", "-3"]);
});

test("issues are worded from the check's facts, with the term and the slot", () => {
  const tn = (t) => termName(t, "da");
  const text = issueText(da, "da", tn, issue("schedule_clash", { codes: ["00700", "00101", "00105"], slot: "E1A", term: "2027-autumn" }));
  assert.match(text, /00700/);
  assert.match(text, /00101 og 00105/);
  assert.match(text, /E1A, Efterår 2027/);
  assert.equal(issueText(s, "en", tn, issue("something_new")), fill(s.i_other, { code: "02450" }));
});

test("a fix reads as what it does", () => {
  const ops = [{ type: "update", item_id: "i1", start_term: "2028-spring" }, { type: "remove", item_id: "i2" }, { type: "add", code: "02105", start_term: "2027-autumn" }];
  const codes = { i1: "02450", i2: "02451" };
  const text = fixText(s, (t) => termName(t, "en"), (id) => codes[id], ops);
  assert.equal(text, "move 02450 to Spring 2028 · remove 02451 · add 02105 in Autumn 2027");
});

test("the export's file name is a slug that keeps Danish letters", () => {
  assert.equal(planFileName("  Min plan: æøå! "), "min-plan-æøå.json");
  assert.equal(planFileName(""), "plan.json");
  assert.equal(planFileName("!!!"), "plan.json");
});

test("notes: one slot each, in a fixed order; a sync note only next to its plan", () => {
  assert.deepEqual(planNotes(flags(), null, undefined), [null, null, null, null, null]);
  assert.deepEqual(planNotes(flags({ newer: true, frozen: true, addFailed: true }), null, undefined), [null, { key: "newerStore" }, null, null, null]);
  assert.deepEqual(planNotes(flags({ unreadable: true, frozen: true }), null, undefined), [{ key: "unreadable" }, { key: "otherTab" }, null, null, null]);
  assert.deepEqual(planNotes(flags({ saveFailed: true, addFailed: true }), null, undefined), [null, null, { key: "saveFailed" }, { key: "saveError" }, null]);
  assert.deepEqual(planNotes(flags(), { id: "a", state: "signedOut" }, "a")[4], { key: "acctSignedOut", signIn: true });
  assert.equal(planNotes(flags(), { id: "a", state: "conflict" }, "b")[4], null);
  assert.deepEqual(planNotes(flags(), { id: null, state: "gone" }, "b")[4], { key: "acctGone", signIn: false });
  assert.equal(planNotes(flags(), { id: "a", state: "saving" }, "a")[4], null);
  for (const state of ["retry", "signedOut", "gone", "refused", "conflict", "unavailable"]) assert.ok(s[planNotes(flags(), { id: null, state }, undefined)[4].key]);
});
