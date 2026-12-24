// The week of a semester (lib/plan-week.ts; PLAN-04, #96).
import { test } from "node:test";
import assert from "node:assert/strict";
import { weekGrid } from "../lib/plan-week.ts";

const item = (item_id, code, start_term, status = "planned") => ({ item_id, code, start_term, status });
const course = (slots, more = {}) => ({ code: "x", title: null, ects: 5, slots, periods: [], weeks: 13, span: 1, ...more });
const plan = (items) => ({ title: "p", start_term: "2027-autumn", ects_target: 30, items });
const GROUP = ["2027-autumn", "2028-jan"];

test("slots become cells; unknown times are named; January has its own lane; failed courses are out", () => {
  const info = { A: course(["E1A"]), B: course(["E1A", "F2A"]), C: course([]), J: course(["January"], { weeks: 3 }) };
  const w = weekGrid(plan([item("a", "A", "2027-autumn"), item("b", "B", "2027-autumn"), item("c", "C", "2027-autumn"), item("j", "J", "2028-jan"), item("f", "A", "2027-autumn", "failed")]), info, GROUP);
  assert.equal(w.main, "2027-autumn");
  assert.deepEqual(w.cells.get("0-0"), ["A", "B"]);
  assert.deepEqual(w.unknown, ["C"]);
  assert.deepEqual(w.halves, [0, 1]);
  assert.deepEqual(w.short, [{ term: "2028-jan", codes: ["J"] }]);
});

test("an alternative schedule is taken when it avoids a clash; the other one is 'or'; evening adds a row", () => {
  const info = { A: course(["E1A"]), B: course(["E1A", "E3A"], { schedule_groups: [["E1A"], ["E3A"]] }), N: course(["E7"]) };
  const w = weekGrid(plan([item("b", "B", "2027-autumn"), item("a", "A", "2027-autumn"), item("n", "N", "2027-autumn")]), info, GROUP);
  assert.deepEqual(w.cells.get("0-0"), ["A"]);
  assert.deepEqual(w.cells.get("1-0"), ["B"]);
  assert.deepEqual(w.maybe.get("0-0"), ["B"]);
  assert.deepEqual(w.halves, [0, 1, 2]);
});

test("a 3-week period alone has the week of the semester it belongs to: a plan always opens", () => {
  const w = weekGrid(plan([item("j", "J", "2028-jan")]), { J: course([]) }, ["2028-jan"]);
  assert.equal(w.main, "2027-autumn");
  assert.deepEqual(w.short, [{ term: "2028-jan", codes: ["J"] }]);
  assert.equal(weekGrid(plan([]), {}, ["2028-jun", "2028-jul"]).main, "2028-spring");
});
