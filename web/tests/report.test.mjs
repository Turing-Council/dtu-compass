// FDB-01 / FDB-04: the course page's "Report a data issue" sends exactly course code, kind and note (e2e/report.spec.ts
// checks the whole path in a browser).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAX_NOTE_BYTES, cleanReport, noteBytes } from "../lib/report.ts";

test("a report keeps the code, the kind and the trimmed note, and nothing else", () => {
  const raw = { code: "01005", kind: "grades", note: "  Rating is 4.1, should be 4.3  ", hp_field: "", url: "https://x/course/01005#v1abc", plan: { items: [] }, extra: 1 };
  assert.deepEqual(cleanReport(raw), { course_code: "01005", kind: "grades", note: "Rating is 4.1, should be 4.3" });
});

test("a blank note is no note", () => {
  assert.equal(cleanReport({ code: "01005", kind: "other", note: "   " }).note, null);
  assert.equal(cleanReport({ code: "01005", kind: "other" }).note, null);
});

test("the honeypot drops the report without saying so", () => {
  assert.equal(cleanReport({ code: "01005", kind: "other", hp_field: "http://spam.example" }), "bot");
});

test("bad input is refused", () => {
  for (const bad of [null, "x", 1, {}, { code: "01005" }, { code: "01005", kind: "typo" }, { code: "bad code", kind: "other" }, { code: "", kind: "other" }, { code: "01005", kind: "other", note: 5 }]) {
    assert.equal(cleanReport(bad), null, JSON.stringify(bad));
  }
});

test("the note cap is 4 KB of UTF-8, not 4096 characters", () => {
  assert.ok(cleanReport({ code: "01005", kind: "other", note: "a".repeat(MAX_NOTE_BYTES) }));
  assert.equal(cleanReport({ code: "01005", kind: "other", note: "a".repeat(MAX_NOTE_BYTES + 1) }), null);
  assert.equal(noteBytes("å"), 2);
  assert.equal(cleanReport({ code: "01005", kind: "other", note: "å".repeat(MAX_NOTE_BYTES / 2 + 1) }), null);
});

// AGT-13: the control is the registry tool report_data_issue, called through the generated client; the generic path test
// (api-paths.test.mjs) then holds it to openapi.json. This pins that the mapping exists.
test("report_data_issue is a registry tool and the web calls it", () => {
  const spec = JSON.parse(readFileSync(new URL("../openapi.json", import.meta.url), "utf8"));
  assert.ok(spec.paths["/api/v1/report_data_issue"]?.post, "in openapi.json");
  assert.match(readFileSync(new URL("../lib/api/client.ts", import.meta.url), "utf8"), /"\/api\/v1\/report_data_issue"/);
  assert.match(readFileSync(new URL("../app/(site)/course/[code]/report-actions.ts", import.meta.url), "utf8"), /api\.reportDataIssue\(report\)/);
});
