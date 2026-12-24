// The check's findings as rows, counts and states (lib/plan-checks.ts; PLAN-05, PLAN-07).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHECKS_KEY, checkOf, clashesIn, fillFits, forgetChecks, inSemester, keepCheck, keptCheck, notAccepted, notNow, rulesOf } from "../lib/plan-checks.ts";

const issue = (code, severity, item_id, more = {}) => ({ code, severity, item_id, related: [], term: null, ...more });
const ISSUES = [
  issue("schedule_clash", "error", "a", { related: ["b"], term: "2028-spring" }),
  issue("schedule_clash", "error", "b", { related: ["a"], term: "2028-spring" }),
  issue("exam_clash", "error", "a", { related: ["b"], term: "2028-spring" }),
  issue("mandatory_prereq_missing", "error", "b"),
  issue("ects_off_target", "warning", null),
  issue("schedule_unknown", "info", "a"),
  issue("general_note", "info", null),
];

test("fill suggestions stay within 5 ECTS over the target; unknown ECTS are kept", () => {
  assert.deepEqual(fillFits([{ ects: 15 }, { ects: 15.5 }, { ects: null }], 20, 30).map((c) => c.ects), [15, null]);
});

test("a shared plan shows the clashes only, each in its semester (SHR-01)", () => {
  const plan = { items: [{ item_id: "a", start_term: "2028-spring" }, { item_id: "b", start_term: "2028-autumn" }] };
  const clashes = clashesIn(ISSUES);
  assert.deepEqual(clashes.map((i) => i.code), ["schedule_clash", "schedule_clash", "exam_clash"]);
  assert.equal(inSemester(clashes, plan, "2028-spring"), true);
  assert.equal(inSemester(clashes, plan, "2028-autumn"), false);
  assert.equal(inSemester([issue("exam_clash", "error", "b")], plan, "2028-autumn"), true, "without a term it is where the course is");
});

test("a check is of one plan: another plan never gets its result (PLAN-05)", () => {
  const check = { result: { issues: [], ects: [], truncated: false, requirements: null }, state: "idle", key: "x", at: 1, of: "a" };
  assert.equal(checkOf(check, "a"), check);
  assert.deepEqual(checkOf(check, "b"), { result: null, state: "busy", of: "b" });
  assert.equal(notAccepted({ programme: "bsc-software-technology", thesis: { start_term: "2027-spring", ects: 30 } }), "invalidThesis");
  assert.equal(notAccepted({ programme: "BEng in Computer Engineering", thesis: { start_term: "2027-spring", ects: 30 } }), "invalidThesis");
  assert.equal(notAccepted({ programme: "msc-computer-science-and-engineering", thesis: { start_term: "2027-spring", ects: 30 } }), "invalidOther");
  assert.equal(notAccepted({ programme: "bsc-software-technology" }), "invalidOther");
});

test("no degree rules is something else than not checked yet (PLAN-13)", () => {
  const rules = { programme: "msc-a" };
  const plan = { programme: "msc-a" };
  assert.equal(rulesOf(null, plan), undefined, "no answer yet");
  assert.equal(rulesOf({ programme: "msc-a", requirements: rules }, plan), rules);
  assert.equal(rulesOf({ programme: "msc-a", requirements: null }, plan), null, "the server has none");
  assert.equal(rulesOf({ programme: "msc-b", requirements: null }, plan), undefined, "the last answer is about another programme");
  assert.equal(rulesOf({ programme: null, requirements: null }, {}), null, "a plan without a programme");
});

test("the last answer is kept with a plan of this browser, for the plan as it is only, and goes with it (PLAN-01, PLAN-05)", () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  const plan = { title: "One", programme: null, start_term: "2028-autumn", ects_target: 30, items: [{ item_id: "i1", code: "02105", start_term: "2028-autumn", status: "passed", grade: 12 }] };
  const result = { issues: [], ects: [], truncated: false, programme: null, requirements: null };
  assert.equal(keptCheck(storage, "a", plan), null);
  // A removed thesis is `null` until the plan is read from storage again: the same plan.
  keepCheck(storage, "a", { ...plan, thesis: null }, result, 5);
  assert.deepEqual(keptCheck(storage, "a", plan), { result, at: 5 }, "with the time of the check");
  assert.doesNotMatch(data.get(CHECKS_KEY), /grade/, "grades are not copied");
  assert.equal(keptCheck(storage, "b", plan), null, "another plan");
  assert.equal(keptCheck(storage, "a", { ...plan, items: [] }), null, "changed since");

  keepCheck(storage, "b", plan, result, 6);
  forgetChecks(storage, [{ id: "b" }]);
  assert.deepEqual([keptCheck(storage, "a", plan), keptCheck(storage, "b", plan)], [null, { result, at: 6 }]);
  forgetChecks(storage, []);
  assert.equal(data.size, 0);

  for (const broken of ["{", "null", "[]", '{"v":0,"of":{"a":{}}}', '{"v":1}', '{"v":1,"of":{"a":null}}']) {
    data.set(CHECKS_KEY, broken);
    assert.equal(keptCheck(storage, "a", plan), null, broken);
  }
  data.clear();
  keepCheck(storage, "a", plan, result, undefined);
  assert.equal(keptCheck(storage, "a", plan), null, "nobody could say from when it is");
});

test("a plan opens with its kept answer until this visit has one", () => {
  const opened = { result: { issues: [] }, state: "busy", key: "x", of: "a", at: 5 };
  assert.equal(checkOf({ result: null, state: "idle", of: "" }, "a", opened), opened);
  const now = { result: null, state: "paused", of: "a" };
  assert.equal(checkOf(now, "a", opened), now);
});

test("the findings are old when the server could not check, not while it does or when it does not take the plan (PLAN-05)", () => {
  const states = ["idle", "busy", "paused", "offline", "limited", "invalid"];
  assert.deepEqual(states.filter((state) => notNow({ result: null, state })), ["paused", "offline", "limited"]);
});
