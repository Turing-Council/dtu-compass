// What counts as "that course doesn't exist" (proxy.ts, lib/api/client.ts): only get_courses' own 404.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readCourseMiss } from "../lib/course-miss.ts";

const body = { code: "course_not_found", message: "No requested course exists.", fix: "x", not_found: [{ code: "ABC12", reason: "unknown_code", suggestions: [{ code: "ABC13", title_en: "A" }], available_years: ["2025-2026"] }] };

test("course_not_found with status 404 is a miss, with suggestions and years", () => {
  assert.deepEqual(readCourseMiss(404, body), { suggestions: [{ code: "ABC13", title_en: "A" }], available_years: ["2025-2026"] });
});

test("a miss without a not_found list is still a miss", () => {
  assert.deepEqual(readCourseMiss(404, { code: "course_not_found" }), { suggestions: undefined, available_years: undefined });
});

test("suggestions and years are trimmed", () => {
  const long = { code: "course_not_found", not_found: [{ suggestions: Array.from({ length: 9 }, (_, i) => ({ code: String(i) })), available_years: Array.from({ length: 20 }, (_, i) => String(i)) }] };
  const miss = readCourseMiss(404, long);
  assert.equal(miss?.suggestions?.length, 5);
  assert.equal(miss?.available_years?.length, 12);
});

test("anything else is a fault, not a missing course", () => {
  assert.equal(readCourseMiss(404, { code: "not_found", message: "Not Found" }), null); // FastAPI routing 404
  assert.equal(readCourseMiss(422, body), null);
  assert.equal(readCourseMiss(500, body), null);
  assert.equal(readCourseMiss(404, { code: "course_not_found_yet" }), null);
  assert.equal(readCourseMiss(404, "Not Found"), null); // not JSON
  assert.equal(readCourseMiss(404, null), null);
  assert.equal(readCourseMiss(404, { not_found: [{ code: "ABC12" }] }), null); // a list alone doesn't count
});
