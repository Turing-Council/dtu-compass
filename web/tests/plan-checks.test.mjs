// The check's findings as rows, counts and states (lib/plan-checks.ts; PLAN-05, PLAN-07).
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRows, checkStatus, clashPairs, fillFits, issuesFor, previewFindings, semesterProblems, verdicts } from "../lib/plan-checks.ts";

const issue = (code, severity, item_id, more = {}) => ({ code, severity, item_id, related: [], term: null, ...more });
const plan = { title: "p", start_term: "2027-autumn", ects_target: 30, items: [{ item_id: "a", code: "A", start_term: "2028-spring" }, { item_id: "b", code: "B", start_term: "2027-autumn" }] };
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

test("rows by term, in time order, the whole plan last; a hint about nothing is left out", () => {
  const { groups, problems } = checkRows(result(ISSUES), plan);
  assert.deepEqual(groups.map((g) => [g.term, g.issues.length]), [["2027-autumn", 1], ["2028-spring", 4], ["", 1]]);
  assert.equal(problems, 5);
  assert.deepEqual(checkRows(null, plan), { groups: [], problems: 0 });
});

test("counts: a clashing pair once, problems per semester, an item's own and named findings", () => {
  assert.deepEqual(verdicts(ISSUES), { clashes: 1, prereqs: 1 });
  assert.equal(semesterProblems(ISSUES, plan, "2027-autumn"), 1);
  assert.equal(semesterProblems(ISSUES, plan, "2028-spring"), 3);
  assert.equal(issuesFor(ISSUES, "b").length, 4);
  assert.deepEqual(clashPairs(ISSUES, ["a", "b"]), ["a>b"]);
  assert.deepEqual(clashPairs(ISSUES, ["a"]), []);
});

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
