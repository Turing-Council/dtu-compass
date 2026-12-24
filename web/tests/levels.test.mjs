// The words Low, Normal, High and Small sample (CRS-02). The cases are the API's own table
// (backend/tests/fixtures/levels.json), so the web app and the server say the same word for the same number.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { level } from "../lib/levels.ts";

const { limits, cases } = JSON.parse(readFileSync(new URL("../../backend/tests/fixtures/levels.json", import.meta.url), "utf8"));

test("every case of the shared table gets the server's word", () => {
  assert.ok(cases.length > 50);
  for (const c of cases) assert.equal(level(limits, c.metric, c.value, c.sample), c.level, JSON.stringify(c));
});

test("the limits are data: other limits give other words", () => {
  const moved = [{ metric: "workload", low_max: 2, high_min: 3, usual: 2.5, decimals: 1, min_sample: 5 }];
  assert.equal(level(moved, "workload", 3.1, 5), "high");
  assert.equal(level(moved, "workload", 3.1, 4), "small_sample");
});

test("a number without limits gets no word", () => {
  assert.equal(level([], "workload", 3.1, 100), null);
  assert.equal(level(limits, "workload", undefined, 100), null);
});
