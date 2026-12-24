// CRS-12: the words on a course's share image.
import { test } from "node:test";
import assert from "node:assert/strict";
import { shareFacts, shareNumbers } from "../lib/share-image.ts";

const course = (over = {}) => ({ ects: 5, offered_periods: ["spring"], slots: ["F4A"], stats: null, ...over });
const counts = (over = {}) => ({ 12: 0, 10: 0, 7: 0, 4: 0, "02": 0, "00": 0, "-3": 0, passed: 0, failed: 0, absent: 0, ...over });
const stats = (grade, ...history) => ({ grade: { state: "ok", avg_grade: null, pass_pct: null, students: null, ...grade }, history: history.map((grade_counts) => ({ grade_counts })) });

test("the top line: ECTS, period and the one weekly time; what is missing is left out", () => {
  assert.equal(shareFacts(course()), "5 ECTS · Spring · Tue 13–17");
  assert.equal(shareFacts(course({ slots: ["F4A", "F2B"] })), "5 ECTS · Spring"); // more than one time
  assert.equal(shareFacts(course({ offered_periods: ["jan"], slots: [] })), "5 ECTS · January");
  assert.equal(shareFacts(course({ offered_periods: ["autumn", "spring"], slots: ["E4A"] })), "5 ECTS · Autumn, Spring");
  assert.equal(shareFacts(course({ ects: 2.5, offered_periods: ["autumn", "jan", "spring"], slots: [] })), "2.5 ECTS");
  assert.equal(shareFacts(course({ ects: null, offered_periods: [], slots: [] })), "");
});

test("the average counts grades only, not the people who did not show up", () => {
  const c = course({ stats: stats({ students: 40, avg_grade: 6.96, pass_pct: 77.4 }, counts({ 7: 20, "-3": 1, absent: 5 }), null, counts({ 12: 14 })) });
  assert.deepEqual(shareNumbers(c, 5), [{ value: "7.0", label: "average of 35 grades" }, { value: "77%", label: "passed" }]);
});

test("pass or fail: no average, and the number of students moves to the pass rate", () => {
  const c = course({ stats: stats({ students: 1402, pass_pct: 94.2 }, counts({ passed: 1320, failed: 82 })) });
  assert.deepEqual(shareNumbers(c, 5), [{ value: "94%", label: "of 1,402 students passed" }]);
});

test("without numbers the image says so in words, never a zero or a dash (CAT-11)", () => {
  assert.equal(shareNumbers(course(), 5), "No grades yet");
  assert.equal(shareNumbers(course({ stats: stats({ state: "no_data" }) }), 5), "No grades yet");
  assert.equal(shareNumbers(course({ stats: stats({ state: "hidden" }) }), 5), "Grades are hidden: 3 or fewer students");
  assert.equal(shareNumbers(course({ stats: stats({ students: 4, avg_grade: 7, pass_pct: 100 }, counts({ 7: 4 })) }), 5), "Too few grades to show");
});
