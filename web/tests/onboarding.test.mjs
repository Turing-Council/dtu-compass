import { test } from "node:test";
import assert from "node:assert/strict";
import { DISMISSED_KEY, progress, remember, REVIEWED_KEY, showSetup } from "../lib/onboarding.ts";
import { SEEN_KEY, STEP_KEY } from "../lib/tour.ts";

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

test("waits for the tour: hidden before it was finished or skipped, and while it runs; dismissing hides it", () => {
  assert.equal(showSetup(store(), store()), false); // the welcome prompt is up
  assert.equal(showSetup(store({ [SEEN_KEY]: "skipped" }), store()), true);
  assert.equal(showSetup(store({ [SEEN_KEY]: "done" }), store()), true);
  assert.equal(showSetup(store({ [SEEN_KEY]: "done" }), store({ [STEP_KEY]: "4" })), false); // a replay runs
  assert.equal(showSetup(store({ [SEEN_KEY]: "done", [DISMISSED_KEY]: "1" }), store()), false);
});

test("broken storage never throws", () => {
  const broken = store({}, true);
  assert.doesNotThrow(() => remember(broken, DISMISSED_KEY));
  assert.equal(showSetup(broken, broken), false);
  assert.equal(progress({ plans: [] }, broken).done.review, false);
});
