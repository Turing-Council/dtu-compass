import { test } from "node:test";
import assert from "node:assert/strict";
import { DISMISSED_KEY, progress, remember, REVIEWED_KEY, showSetup } from "../lib/onboarding.ts";

/** A Storage stand-in; `broken` throws like a disabled one. */
function store(init = {}, broken = false) {
  const m = new Map(Object.entries(init));
  const guard = () => {
    if (broken) throw new Error("SecurityError");
  };
  return {
    m,
    getItem: (k) => (guard(), m.has(k) ? m.get(k) : null),
    setItem: (k, v) => (guard(), m.set(k, String(v))),
    removeItem: (k) => (guard(), m.delete(k)),
  };
}

test("a new student: nothing done, connecting comes first; a missing agent_connected reads as not connected", () => {
  assert.deepEqual(progress({ plans: [] }, store()), { done: { connect: false, import: false, review: false }, next: "connect", count: 0 });
  assert.equal(progress({ agent_connected: null, plans: [] }, store()).next, "connect");
});

test("steps are done independently; next is the first undone one", () => {
  const p = progress({ agent_connected: true, plans: [{ item_count: 0 }, { item_count: 3 }] }, store());
  assert.deepEqual(p, { done: { connect: true, import: true, review: false }, next: "review", count: 2 });
  // an empty plan doesn't count as brought in
  assert.equal(progress({ agent_connected: true, plans: [{ item_count: 0 }] }, store()).next, "import");
  // a plan in, not connected: connect still comes first
  const q = progress({ agent_connected: false, plans: [{ item_count: 1 }] }, store({ [REVIEWED_KEY]: "1" }));
  assert.deepEqual(q, { done: { connect: false, import: true, review: true }, next: "connect", count: 2 });
});

test("all done: no next step", () => {
  assert.deepEqual(progress({ agent_connected: true, plans: [{ item_count: 5 }] }, store({ [REVIEWED_KEY]: "1" })), {
    done: { connect: true, import: true, review: true },
    next: null,
    count: 3,
  });
});

test("copying the review prompt is remembered", () => {
  const local = store();
  remember(local, REVIEWED_KEY);
  assert.equal(progress({ plans: [] }, local).done.review, true);
});

test("shown until dismissed, also for someone who once saw or skipped the old tour", () => {
  assert.equal(showSetup(store()), true);
  for (const old of ["done", "skipped"]) assert.equal(showSetup(store({ tour: old })), true);
  assert.equal(showSetup(store({ [DISMISSED_KEY]: "1" })), false);
});

test("broken storage never throws", () => {
  const broken = store({}, true);
  assert.doesNotThrow(() => remember(broken, DISMISSED_KEY));
  assert.equal(showSetup(broken), true);
  assert.equal(progress({ plans: [] }, broken).done.review, false);
});
