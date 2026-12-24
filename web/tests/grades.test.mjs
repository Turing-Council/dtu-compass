import { test } from "node:test";
import assert from "node:assert/strict";
import { passShares, percentShares, plural, shareLabel } from "../lib/grades.ts";

const sum = (a) => a.reduce((s, n) => s + n, 0);

test("percentShares sums to 100 with largest-remainder rounding", () => {
  const counts = [38, 61, 84, 52, 29, 21, 9]; // naive rounding gives 101
  const p = percentShares(counts);
  assert.equal(sum(p), 100);
  assert.deepEqual(p, [13, 21, 28, 18, 10, 7, 3]);
  assert.equal(sum(percentShares([1, 1, 1])), 100);
  assert.deepEqual(percentShares([12, 3]), [80, 20]);
});

test("passShares rounds the pass rate as the server does, and still sums to 100", () => {
  assert.deepEqual(passShares([144, 2, 5]), [95, 1, 4]); // largest remainder would say 96%
  assert.deepEqual(passShares([13, 0, 0]), [100, 0, 0]);
  assert.deepEqual(passShares([0, 0, 0]), [0, 0, 0]);
  for (const c of [[1, 1, 1], [2, 3, 7], [999, 1, 0]]) assert.equal(sum(passShares(c)), 100);
});

test("percentShares of nothing is all zero", () => {
  assert.deepEqual(percentShares([0, 0]), [0, 0]);
});

test("shareLabel shows <1% for small non-zero shares", () => {
  assert.equal(shareLabel(1, 0), "<1%");
  assert.equal(shareLabel(0, 0), "0%");
  assert.equal(shareLabel(5, 12), "12%");
});

test("plural", () => {
  assert.equal(plural(1, "response", "responses"), "1 response");
  assert.equal(plural(1200, "response", "responses"), "1,200 responses");
});
