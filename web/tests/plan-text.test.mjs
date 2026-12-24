// The planner's wording (lib/plan-text.ts; PLAN-05, UX-04).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaries } from "../lib/i18n.ts";
import { ectsText, fill, gradeText, issueText, planFileName, planMessages, plural, termName } from "../lib/plan-text.ts";

const s = dictionaries.en.plan.client;
const da = dictionaries.da.plan.client;
const issue = (code, more = {}) => ({ code, severity: "error", item_id: "i1", related: [], codes: ["02450"], term: null, missing_any_of: [], slot: null, exam_slot: null, offered_periods: [], ects: null, target: null, fix_ops: [], ...more });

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

test("the export's file name is a slug that keeps Danish letters", () => {
  assert.equal(planFileName("  Min plan: æøå! "), "min-plan-æøå.json");
  assert.equal(planFileName(""), "plan.json");
  assert.equal(planFileName("!!!"), "plan.json");
});

test("messages about keeping the plan: the most important first, each only where it belongs", () => {
  const flags = (f = {}) => ({ unreadable: false, saveFailed: false, blocked: false, frozen: false, newer: false, addFailed: false, otherTab: null, ...f });
  const keys = (f, sync = null, open = undefined, connected = true) => planMessages(flags(f), sync, open, connected).map((m) => m.key);
  assert.deepEqual(keys({}), []);
  assert.deepEqual(keys({ newer: true, frozen: true, addFailed: true }), ["newer"]);
  assert.deepEqual(keys({ unreadable: true, frozen: true }), ["frozen", "unreadable"]);
  assert.deepEqual(keys({ saveFailed: true }), ["notSaved"]);
  assert.deepEqual(keys({ saveFailed: true, blocked: true, addFailed: true }), ["noKeep"]); // one reason, said once
  assert.deepEqual(keys({ addFailed: true }), ["notAdded"]);
  assert.deepEqual(keys({ otherTab: "kept", saveFailed: true }, null, "a"), []); // an account plan is open: it is not about it
  assert.deepEqual(keys({ otherTab: "changed" }, null, undefined, false), ["otherTab", "offline"]);
  assert.deepEqual(keys({}, { id: "a", state: "signedOut" }, "a"), ["signedOut"]);
  assert.deepEqual(keys({}, { id: "a", state: "conflict" }, "b"), []);
  assert.deepEqual(keys({}, { id: null, state: "gone" }, "b"), ["gone"]);
  assert.deepEqual(keys({}, { id: "a", state: "saving" }, "a"), []);
  assert.deepEqual(keys({}, { id: "a", state: "retry" }, "a"), ["notSavedAccount"]);
  assert.deepEqual(keys({}, { id: "a", state: "retry" }, "a", false), ["offline"]); // it waits for the connection
  for (const t of Object.values(dictionaries).map((d) => d.plan.client))
    for (const key of ["newer", "frozen", "unreadable", "notSaved", "noKeep", "notAdded", "signedOut", "notSavedAccount", "refused", "conflict", "gone", "unavailable", "otherTab"]) assert.ok(t[`b_${key}`] && t[`b_${key}Text`], key);
});
