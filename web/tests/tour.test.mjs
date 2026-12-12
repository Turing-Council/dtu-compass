import { test } from "node:test";
import assert from "node:assert/strict";
import { clearStep, endTour, goTo, onStepPage, readStep, SEEN_KEY, shouldWelcome, STEP_KEY, STEPS, stepPath } from "../lib/tour.ts";
import { dictionaries } from "../lib/i18n.ts";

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

test("first visit: welcome shows; a running tour or a remembered end hides it", () => {
  assert.equal(shouldWelcome(store(), store()), true);
  assert.equal(shouldWelcome(store(), store({ [STEP_KEY]: "2" })), false);
  assert.equal(shouldWelcome(store({ [SEEN_KEY]: "skipped" }), store()), false);
  assert.equal(shouldWelcome(store({ [SEEN_KEY]: "done" }), store()), false);
});

test("the step survives a page load (sessionStorage) and junk reads as no tour", () => {
  const session = store();
  assert.equal(readStep(session), null);
  assert.equal(goTo(session, 3), 3);
  assert.equal(readStep(session), 3); // the next route's page reads the same session
  for (const junk of ["-1", "1.5", "abc", "", String(STEPS.length)]) assert.equal(readStep(store({ [STEP_KEY]: junk })), null, junk);
});

test("goTo clamps to the steps", () => {
  const session = store();
  assert.equal(goTo(session, -4), 0);
  assert.equal(goTo(session, 99), STEPS.length - 1);
});

test("skip and finish are remembered and stop the tour", () => {
  for (const how of ["skipped", "done"]) {
    const [local, session] = [store(), store({ [STEP_KEY]: "4" })];
    endTour(local, session, how);
    assert.equal(local.m.get(SEEN_KEY), how);
    assert.equal(readStep(session), null);
    assert.equal(shouldWelcome(local, session), false);
  }
});

test("storage that throws never breaks the page", () => {
  const broken = store({}, true);
  assert.equal(readStep(broken), null);
  assert.equal(shouldWelcome(broken, broken), true);
  assert.equal(goTo(broken, 2), 2);
  assert.doesNotThrow(() => endTour(broken, broken, "skipped"));
});

test("steps cross the routes in order, on the demo course", () => {
  assert.deepEqual(
    STEPS.map((s) => stepPath(s, "02105")),
    ["/search", "/course/02105", "/course/02105", "/course/02105", "/plan", "/plan", "/connect"],
  );
});

test("a step shows only on its own page, in either language; leaving clears it without remembering", () => {
  assert.equal(onStepPage(0, "02105", "/search"), true);
  assert.equal(onStepPage(0, "02105", "/da/search"), true);
  assert.equal(onStepPage(1, "02105", "/course/02105"), true);
  assert.equal(onStepPage(1, "02105", "/da/course/02105"), true);
  assert.equal(onStepPage(1, "02105", "/plan"), false); // followed a nav link mid-tour
  assert.equal(onStepPage(1, "02105", "/course/02105/2024-2025"), false);
  assert.equal(onStepPage(1, "02105", "/dahl/course/02105"), false);
  const [local, session] = [store(), store({ [STEP_KEY]: "1" })];
  clearStep(session);
  assert.equal(readStep(session), null);
  assert.equal(shouldWelcome(local, session), true); // not finished or skipped: the welcome may come back later
});

test("every step has a title and a body in both languages", () => {
  for (const [locale, t] of Object.entries(dictionaries)) {
    for (const s of STEPS) assert.ok(t.tour.steps[s.id]?.title && t.tour.steps[s.id]?.body, `${locale} ${s.id}`);
  }
});
