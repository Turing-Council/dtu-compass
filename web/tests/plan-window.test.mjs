// components/plan/use-planner.ts: which element gets the focus after a window.
import assert from "node:assert/strict";
import { test } from "node:test";
import { focusAfterWindow } from "../lib/plan-window.ts";

test("after a window the focus goes back to what had it, or to what the caller names", () => {
  assert.equal(focusAfterWindow(null, undefined, "button"), "button");
  assert.equal(focusAfterWindow(null, "plan name", "menu row"), "plan name");
});

test("a window that leads to another keeps the first way back", () => {
  assert.equal(focusAfterWindow("add button", undefined, "button in the first window"), "add button");
  assert.equal(focusAfterWindow("add button", "plan name", "button in the first window"), "plan name");
});
