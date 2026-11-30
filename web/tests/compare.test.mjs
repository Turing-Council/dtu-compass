import { test } from "node:test";
import assert from "node:assert/strict";
import { readCodes } from "../lib/compare.ts";

test("readCodes accepts c or codes, commas, spaces and repeats; upper-cases and de-duplicates", () => {
  assert.deepEqual(readCodes({ c: "02105, 01017" }), { codes: ["02105", "01017"], invalid: [], extra: 0 });
  assert.deepEqual(readCodes({ codes: "02105,01017" }).codes, ["02105", "01017"]);
  assert.deepEqual(readCodes({ c: ["02105", "01017 02105", "kb"] }).codes, ["02105", "01017", "KB"]);
  assert.deepEqual(readCodes({}), { codes: [], invalid: [], extra: 0 });
});

test("readCodes separates malformed entries and caps at four", () => {
  assert.deepEqual(readCodes({ c: "02105,<b>,0210501017xx" }), { codes: ["02105"], invalid: ["<B>", "0210501017XX"], extra: 0 });
  assert.deepEqual(readCodes({ c: "1,2,3,4,5,6" }), { codes: ["1", "2", "3", "4"], invalid: [], extra: 2 });
});
