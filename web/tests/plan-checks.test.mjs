// The check's findings as rows, counts and states (lib/plan-checks.ts; PLAN-05, PLAN-07).
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkStatus, clashesIn, fillFits, inSemester, previewFindings } from "../lib/plan-checks.ts";

const issue = (code, severity, item_id, more = {}) => ({ code, severity, item_id, related: [], term: null, ...more });
const result = (issues) => ({ issues, ects: [], truncated: false, requirements: null });
const ISSUES = [
  issue("schedule_clash", "error", "a", { related: ["b"], term: "2028-spring" }),
  issue("schedule_clash", "error", "b", { related: ["a"], term: "2028-spring" }),
  issue("exam_clash", "error", "a", { related: ["b"], term: "2028-spring" }),
  issue("mandatory_prereq_missing", "error", "b"),
  issue("ects_off_target", "warning", null),
  issue("schedule_unknown", "info", "a"),
  issue("general_note", "info", null),
];

test("while a check runs or fails the old result stays: only an idle one is fresh", () => {
  const old = result([]);
  assert.deepEqual(checkStatus({ state: "idle", result: old }), { fresh: true, stale: false, status: null });
  assert.deepEqual(checkStatus({ state: "busy", result: null }), { fresh: false, stale: false, status: "checking" });
  assert.deepEqual(checkStatus({ state: "busy", result: old }), { fresh: false, stale: false, status: null });
  for (const state of ["paused", "offline", "limited"]) {
    assert.deepEqual(checkStatus({ state, result: old }), { fresh: false, stale: true, status: state });
    assert.deepEqual(checkStatus({ state, result: null }), { fresh: false, stale: false, status: state });
  }
});

test("a preview counts problems and warnings, not hints", () => {
  const found = previewFindings(result(ISSUES));
  assert.deepEqual([found.found.length, found.errors, found.warnings], [5, 4, 1]);
  assert.deepEqual(previewFindings(null), { found: [], errors: 0, warnings: 0 });
});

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
