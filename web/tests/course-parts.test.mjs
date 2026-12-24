// The numbers and words of the shared course parts, without a browser (CRS-02, CRS-04, UX-04, CAT-11).
import { test } from "node:test";
import assert from "node:assert/strict";
import { countText, dateText, fill, percent, weekCells, whenParts } from "../lib/format.ts";
import { barHeights, GRADE_ORDER, gradeText, gradeTotal, gradeView, sumGrades } from "../lib/grades.ts";
import { makeI18n } from "../lib/i18n.ts";

const en = makeI18n("en").parts;
const da = makeI18n("da").parts;
const when = (periods, slots, schedule_groups) => ({ offered_periods: periods, slots, schedule_groups });

test("bars go from −3 to 12, the highest is the full height, nobody is no bar, a few still show", () => {
  assert.deepEqual(GRADE_ORDER.map(gradeText), ["−3", "00", "02", "4", "7", "10", "12"]);
  assert.deepEqual(barHeights({ "-3": 0, "00": 50, "02": 1, 4: 100, 7: 1000, 10: 500, 12: 250 }, 3), [0, 5, 3, 10, 100, 50, 25]);
  assert.deepEqual(barHeights({}), [0, 0, 0, 0, 0, 0, 0]);
});

test("the number beside the average counts grades from −3 to 12 only", () => {
  assert.equal(gradeTotal({ 12: 3, 7: 2, "-3": 1, passed: 40, failed: 9, absent: 5 }), 6);
  assert.deepEqual(sumGrades([{ 12: 1 }, null, { 12: 2, "00": 4 }]), { "-3": 0, "00": 4, "02": 0, 4: 0, 7: 0, 10: 0, 12: 3 });
  assert.equal(sumGrades([null, {}]), null);
});

test("what can be said about the grades", () => {
  const g = (o) => gradeView({ state: "ok", students: 100, avg_grade: 7, pass_pct: 90, ...o }, 5);
  assert.equal(g({}), "shown");
  assert.equal(g({ avg_grade: null }), "pass_fail");
  assert.equal(g({ students: 4 }), "few");
  assert.equal(g({ students: 5 }), "shown");
  assert.equal(g({ state: "hidden", avg_grade: null, pass_pct: null }), "hidden");
  assert.equal(g({ state: "no_data" }), "none");
  assert.equal(g({ avg_grade: null, pass_pct: null }), "none");
});

test("percent, counts and dates in both languages; a missing number stays missing", () => {
  assert.equal(percent(73.6), "74%");
  assert.equal(percent(73.6, "da-DK"), "74\u00a0%");
  assert.equal(percent(0), "0%");
  assert.equal(percent(null), null);
  assert.equal(countText(1, en.answers), "1 answer");
  assert.equal(countText(1318, en.answers), "1,318 answers");
  assert.equal(countText(1318, da.grades, "da-DK"), "1.318 karakterer");
  assert.equal(fill("{a} of {b}", { a: 1 }), "1 of {b}");
  assert.equal(dateText("2026-06-04"), "4 Jun 2026");
  assert.equal(dateText("2026-06-04", "da", "long"), "4. juni 2026");
});

test("when a course runs", () => {
  const text = (c, l = en, inside) => Object.values(whenParts(c, l, inside));
  assert.deepEqual(text(when(["spring"], ["F4A"])), ["Spring", "Tue 13–17"]);
  assert.deepEqual(text(when(["spring"], ["F4A"]), da), ["Forår", "Tir 13–17"]);
  assert.deepEqual(text(when(["spring"], ["F4A"]), da, true), ["Forår", "tir 13–17"]);
  assert.deepEqual(text(when(["autumn"], ["E5A", "E5B"])), ["Autumn", "Wed 8–17"]);
  assert.deepEqual(text(when(["autumn"], ["E1A", "E1B"])), ["Autumn", "Mon 8–12, Thu 13–17"]);
  assert.deepEqual(text(when(["autumn"], ["E1A", "E3A"], [["E1A"], ["E3A"]])), ["Autumn", "Mon 8–12 or Tue 8–12"]);
  assert.deepEqual(text(when(["autumn"], ["E7"])), ["Autumn", "Tue 18–22"]);
  assert.deepEqual(text(when(["spring"], [])), ["Spring", "No fixed time"]);
  assert.deepEqual(text(when(["jun"], [])), ["June", "3 weeks"]);
  assert.deepEqual(text(when(["jun", "jan", "aug"], [])), ["January, June or August", "3 weeks"]);
  assert.deepEqual(text(when(["spring", "autumn"], ["E4A", "F4A"])), ["Autumn or spring", "Tue 13–17"]);
  assert.deepEqual(text(when(["spring", "autumn"], ["E4A", "F4B"])), ["Autumn or spring", null]); // which is which?
  assert.deepEqual(text(when([], [])), ["Term not given", null]);
});

test("the small week picture takes the first schedule of a period the course runs in", () => {
  assert.deepEqual(weekCells(when(["spring"], ["E1A", "F4A"])), [{ day: 1, half: 1 }]);
  assert.deepEqual(weekCells(when(["autumn"], ["E1A", "E3A"], [["E1A"], ["E3A"]])), [{ day: 0, half: 0 }]);
  assert.deepEqual(weekCells(when(["jun"], [])), []);
});

test("who signed up and got no grade is absent, in both languages", () => {
  assert.equal(countText(72, en.absent), "72 absent");
  assert.equal(countText(72, da.absent, "da-DK"), "72 fraværende");
  assert.equal(en.split.absent, "absent");
  assert.equal(da.split.absent, "fraværende");
  assert.equal(da.tile.few, "For få til at sige noget");
});
