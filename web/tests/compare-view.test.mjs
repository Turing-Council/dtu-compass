import assert from "node:assert/strict";
import { test } from "node:test";
import { allSame, compareQuery, overlapPairs, showCode, shownPair } from "../lib/compare-view.ts";
import { readCodes } from "../lib/compare.ts";

test("compareQuery writes the address that readCodes reads back", () => {
  assert.equal(compareQuery([]), "");
  assert.equal(compareQuery([], true), "");
  assert.equal(compareQuery(["02105", "02452"]), "?c=02105,02452");
  assert.equal(compareQuery(["02105", "02452"], true), "?c=02105,02452&differs=1");
  const q = Object.fromEntries(new URLSearchParams(compareQuery(["02105", "KU001"], true)));
  assert.deepEqual(readCodes(q).codes, ["02105", "KU001"]);
});

test("overlapPairs names every pair once, whichever course lists the other", () => {
  const c = (code, ...locks) => ({ code, point_lock_codes: locks });
  assert.deepEqual(overlapPairs([c("02402", "02323"), c("02323"), c("01005"), c("02403", "02402", "02323")]), [
    ["02402", "02323"],
    ["02402", "02403"],
    ["02323", "02403"],
  ]);
  assert.deepEqual(overlapPairs([c("01005", "01004")]), []);
});

test("allSame needs two courses or more", () => {
  assert.equal(allSame([]), false);
  assert.equal(allSame(["5"]), false);
  assert.equal(allSame(["5", "5", "5"]), true);
  assert.equal(allSame(["5", "10"]), false);
});

test("a phone shows two courses; a press replaces the one shown longest", () => {
  const codes = ["a", "b", "c", "d"];
  let shown = shownPair([], codes);
  assert.deepEqual(shown, ["a", "b"]);
  shown = showCode(shown, "c");
  assert.deepEqual(shown, ["b", "c"]);
  assert.deepEqual(showCode(shown, "c"), ["b", "c"]);
  shown = showCode(shown, "a");
  assert.deepEqual(shown, ["c", "a"]);
  // A removed course leaves, the first other fills in.
  assert.deepEqual(shownPair(shown, ["a", "b", "d"]), ["a", "b"]);
  assert.deepEqual(shownPair(shown, ["c"]), ["c"]);
});
