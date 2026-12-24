import assert from "node:assert/strict";
import { test } from "node:test";
import { current, newLocal } from "../lib/plan.ts";
import { forgetWish, setWish, waitingCourse, withWish } from "../lib/plan-wish.ts";

const box = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};
const NOW = new Date(2026, 10, 1);
const store = (items = []) => ({ v: 1, active: "p", plans: [newLocal({ title: "", programme: null, start_term: "2026-autumn", ects_target: 30, items }, "p", "", 1)] });

test("the course that waited is in the new plan, in its next term, once", () => {
  const s = box();
  setWish(s, "02451", ["spring"], NOW.getTime());
  const made = withWish(store(), "p", s, NOW);
  assert.deepEqual(current(made.plans[0]).items.map((i) => [i.code, i.start_term]), [["02451", "2027-spring"]]);
  assert.equal(made.plans[0].versions.length, 2);
  const again = store();
  assert.equal(withWish(again, "p", s, NOW), again);
});

test("no wish, an old one, a broken one, or a course the plan has already: the plan is as it was", () => {
  const plain = store();
  assert.equal(withWish(plain, "p", box(), NOW), plain);
  const old = box();
  setWish(old, "02451", [], NOW.getTime() - 60 * 60_000);
  assert.equal(withWish(plain, "p", old, NOW), plain);
  const broken = box();
  broken.setItem("plan-wish", '{"code":"<b>"}');
  assert.equal(withWish(plain, "p", broken, NOW), plain);
  const has = box();
  setWish(has, "02451", ["spring"], NOW.getTime());
  const full = store([{ item_id: "a", code: "02451", start_term: "2027-spring", status: "planned" }]);
  assert.equal(withWish(full, "p", has, NOW), full);
});

test("the course that waits can be named before, and forgotten (CRS-03)", () => {
  const s = box();
  setWish(s, "02451", ["spring"], NOW.getTime());
  const plan = (code) => ({ items: [{ item_id: "i1", code, start_term: "2026-autumn", status: "planned" }] });
  assert.equal(waitingCourse(s, plan("02105"), NOW.getTime()), "02451");
  assert.equal(waitingCourse(s, plan("02451"), NOW.getTime()), null);
  forgetWish(s);
  assert.equal(waitingCourse(s, plan("02105"), NOW.getTime()), null);
});
