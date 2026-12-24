import assert from "node:assert/strict";
import { test } from "node:test";
import { effectOf, notOfferedIn, takeBack, termsToChoose } from "../lib/add-to-plan.ts";
import { rowState } from "../lib/plan-add.ts";
import { addCourse, commit, current, newLocal, nextOfferedTerm } from "../lib/plan.ts";

const NOV = new Date(2026, 10, 1); // the coming term is spring 2027
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const plan = (items, more = {}) => newLocal({ title: "", programme: null, start_term: "2026-autumn", ects_target: 30, items, ...more }, "p", "", 1);
const item = (code, start_term, n, more) => ({ item_id: `i${n}`, code, start_term, status: "planned", ...more });
const course = (code, slots, periods, more) => ({ code, title: code, ects: 5, slots, periods, weeks: 13, span: 1, ...more });
const INFO = {
  "02451": course("02451", ["F4A"], ["spring"]),
  "02477": course("02477", ["F4A"], ["spring"]),
  "02456": course("02456", ["F2A"], ["spring"], { ects: 27.5 }),
  "02403": course("02403", [], ["jun"], { weeks: 3 }),
  "02443": course("02443", [], ["jun"], { weeks: 3 }),
};

test("the choices are the next terms the course runs in, never before the plan starts", () => {
  assert.deepEqual(termsToChoose(["spring"], NOV), ["2027-spring", "2028-spring"]);
  assert.deepEqual(termsToChoose(["autumn", "spring"], NOV), ["2027-spring", "2027-autumn", "2028-spring", "2028-autumn"]);
  assert.deepEqual(termsToChoose(["spring"], NOV, "2027-autumn"), ["2028-spring", "2029-spring"]);
  assert.deepEqual(termsToChoose([], NOV).length, 4);
  assert.deepEqual(notOfferedIn(["spring"]), ["autumn"]);
  assert.deepEqual(notOfferedIn(["jun"]), ["autumn", "spring"]);
  assert.deepEqual(notOfferedIn([]), []);
});

// The first term that has not begun (CRS-03), 3-week periods included. With a plan that began in autumn 2026.
const SEASONS = [
  ["24 December", new Date(2026, 11, 24), "2027-jan"],
  ["1 October", new Date(2026, 9, 1), "2027-jan"],
  ["1 March", new Date(2027, 2, 1), "2027-jun"],
  ["10 June", new Date(2027, 5, 10), "2027-jul"],
  ["1 August", new Date(2027, 7, 1), "2027-autumn"],
];
const EVERY = ["autumn", "jan", "spring", "jun", "jul", "aug"];
for (const [day, now, first] of SEASONS)
  test(`on ${day} the first choice is the next term, also a 3-week period`, () => {
    assert.equal(termsToChoose(EVERY, now, "2026-autumn")[0], first);
    assert.equal(nextOfferedTerm(EVERY, now, "2026-autumn"), first);
    // A plan that starts later is still the limit: the student is not there before.
    assert.equal(termsToChoose(EVERY, now, "2028-spring")[0], "2028-spring");
    // DTU does not say when it runs: a semester, never a 3-week period.
    assert.match(termsToChoose([], now)[0], /(autumn|spring)$/);
    assert.equal(nextOfferedTerm([], now), termsToChoose([], now)[0]);
  });
test("a January, a June and an August course are offered in the coming period", () => {
  assert.deepEqual(termsToChoose(["jan"], new Date(2026, 11, 24), "2026-autumn"), ["2027-jan", "2028-jan"]);
  assert.deepEqual(termsToChoose(["jun"], new Date(2027, 2, 1), "2026-autumn"), ["2027-jun", "2028-jun"]);
  assert.deepEqual(termsToChoose(["aug"], new Date(2027, 5, 10), "2026-autumn"), ["2027-aug", "2028-aug"]);
});

test("a free place in the week fits, and the ECTS count the course", () => {
  assert.deepEqual(effectOf(plan([]), "02451", "2027-spring", INFO, DAYS), { kind: "fits", ects: 5, goal: 30 });
  assert.deepEqual(effectOf(plan([item("02456", "2027-spring", 1)]), "02451", "2027-spring", INFO, DAYS), { kind: "over", ects: 32.5, goal: 30 });
});

test("the same time as another course is named with its time; a failed course takes no time", () => {
  assert.deepEqual(effectOf(plan([item("02477", "2027-spring", 1)]), "02451", "2027-spring", INFO, DAYS), { kind: "clash", code: "02477", at: "Tue 13–17" });
  assert.equal(effectOf(plan([item("02477", "2027-spring", 1, { status: "failed" })]), "02451", "2027-spring", INFO, DAYS).kind, "fits");
  assert.deepEqual(effectOf(plan([item("02443", "2027-jun", 1)]), "02403", "2027-jun", INFO, DAYS), { kind: "clash", code: "02443", at: null });
});

test("a term after the plan's end adds a semester; without facts nothing is said", () => {
  assert.deepEqual(effectOf(plan([]), "02451", "2028-spring", INFO, DAYS), { kind: "adds" });
  assert.equal(effectOf(plan([]), "99999", "2027-spring", INFO, DAYS), null);
});

test("Undo takes back the course that was added, but nothing that came after it", () => {
  const store = { v: 1, active: "p", plans: [plan([])] };
  const added = addCourse(store, "p", "02451", "2027-spring", "+ 02451", { id: "n", title: "", label: "" }, 50).store;
  assert.equal(current(takeBack(added, "p", 50).plans[0]).items.length, 0);
  const changed = { ...added, plans: added.plans.map((p) => commit(p, { ...current(p), title: "New" }, "", 60)) };
  assert.equal(takeBack(changed, "p", 50), null);
  assert.equal(takeBack(store, "p", 50), null);
});

test("Undo opens the plan again that was open before the course went into another one", () => {
  const store = { v: 1, active: "p", plans: [plan([]), { ...plan([]), id: "q" }] };
  const added = addCourse(store, "q", "02451", "2027-spring", "+ 02451", { id: "n", title: "", label: "" }, 50).store;
  assert.equal(added.active, "q");
  assert.equal(takeBack(added, "q", 50, "p").active, "p");
  assert.equal(takeBack(added, "q", 50, null).active, null); // none was chosen: the first one is shown
  assert.equal(takeBack(added, "q", 50).active, "q"); // Undo of "Remove from plan"
  assert.equal(takeBack({ ...added, active: "p" }, "q", 50, null).active, "p"); // opened since by the student
  assert.equal(takeBack({ ...added, plans: added.plans.slice(1) }, "q", 50, "p").active, "q"); // deleted since
});

test("one rule for a clash, on a course page and in the planner's Add courses", () => {
  const facts = {
    ...INFO,
    "02110": course("02110", ["F4A", "F1A"], ["spring"], { schedule_groups: [["F4A"], ["F1A"]] }), // two groups, one of them free
    "02111": course("02111", ["F4A", "F2A"], ["spring"], { schedule_groups: [["F4A"], ["F2A"]] }), // both groups taken
    "02112": course("02112", ["F3A"], ["spring"], { weeks: 16, span: 5 }), // runs on into the 3-week periods
  };
  const clash = (code, term, ...items) => {
    const mine = plan(items);
    const effect = effectOf(mine, code, term, facts, DAYS);
    const row = rowState(current(mine), facts, [], facts[code], term);
    assert.equal(row.kind === "clash" ? row.other : null, effect?.kind === "clash" ? effect.code : null, code);
    if (row.kind === "clash") assert.equal(row.cell === null, effect.at === null);
    return row.kind === "clash" ? row.other : null;
  };
  const spring = [item("02477", "2027-spring", 1), item("02456", "2027-spring", 2)];
  assert.equal(clash("02451", "2027-spring", ...spring), "02477"); // the same time
  assert.equal(clash("02110", "2027-spring", ...spring), null); // one group fits
  assert.equal(clash("02111", "2027-spring", ...spring), "02477"); // no group fits
  assert.equal(clash("02403", "2027-jun", item("02443", "2027-jun", 1)), "02443"); // two courses in one 3-week period
  assert.equal(clash("02403", "2027-jun", item("02112", "2027-spring", 1)), "02112"); // also one that began before it
  assert.equal(clash("02451", "2027-spring", item("02477", "2027-spring", 1, { status: "failed" })), null); // a failed course
});
