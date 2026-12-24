import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceLines } from "../lib/sources.ts";

test("one date per source; grades and evaluations share a line only on the same day (CAT-12)", () => {
  assert.deepEqual(sourceLines({ info: "2026-12-21", grades: "2026-11-29", evals: "2026-11-29" }), [{ key: "info", date: "2026-12-21" }, { key: "both", date: "2026-11-29" }]);
  assert.deepEqual(sourceLines({ info: "2026-12-21", grades: "2026-09-01", evals: "2026-07-15" }).map((l) => l.key), ["info", "grades", "evals"]);
});

test("a source without a date is left out (CAT-11)", () => {
  assert.deepEqual(sourceLines({ info: null, grades: null, evals: "2026-07-15" }), [{ key: "evals", date: "2026-07-15" }]);
  assert.deepEqual(sourceLines({ info: null, grades: null, evals: null }), []);
  assert.deepEqual(sourceLines({}), []);
});
