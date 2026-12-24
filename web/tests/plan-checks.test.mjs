// The check's findings as rows, counts and states (lib/plan-checks.ts; PLAN-05, PLAN-07).
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkOf, clashesIn, fillFits, inSemester, notAccepted, rulesOf } from "../lib/plan-checks.ts";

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
