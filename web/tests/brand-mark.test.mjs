import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The empty states (404, unavailable, error) show this file instead of the inline CompassMark (PERF-03).
test("public/brand/dtu-compass-mark.svg is the brand master (copy assets/brand/dtu-compass-mark.svg over it)", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url));
  assert.ok(read("../public/brand/dtu-compass-mark.svg").equals(read("../../assets/brand/dtu-compass-mark.svg")));
});
