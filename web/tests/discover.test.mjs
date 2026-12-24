import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanBasket, isWeak, mostLike, takeFor, WEAK_TOP_SCORE } from "../lib/discover.ts";

test("cleanBasket keeps code-shaped strings, upper-cased, unique, at most 20", () => {
  assert.deepEqual(cleanBasket(["02105", "ku181", "KU181", "", "../x", 5, null, "a".repeat(11)]), ["02105", "KU181"]);
  assert.equal(cleanBasket(Array.from({ length: 30 }, (_, i) => String(10000 + i))).length, 20);
  assert.deepEqual(cleanBasket("02105"), []);
});

test("isWeak below the documented threshold", () => {
  assert.equal(isWeak(WEAK_TOP_SCORE - 0.01), true);
  assert.equal(isWeak(WEAK_TOP_SCORE), false);
});

test("mostLike: the clearly nearest course of the list, else nothing", () => {
  const b = (code, similarity, source = "course") => ({ source, code, similarity });
  assert.equal(mostLike([b("02451", 0.87), b("02456", 0.88)]), "02456");
  assert.equal(mostLike([b("02451", 0.875), b("02456", 0.88)]), null); // as near
  assert.equal(mostLike([b("02451", 0.9)]), null); // always that one
  assert.equal(mostLike([b("02451", 0.9), b(null, 0.2, "text")]), null); // words are not a course
});

test("takeFor: enough courses to leave ten without the hidden ones", () => {
  assert.equal(takeFor(["a", "x", "b", "c"], ["x"], 2), 3);
  assert.equal(takeFor(["a", "b", "x"], ["x"], 2), 2); // the hidden one comes later: the next part starts there
  assert.equal(takeFor(["a", "x"], ["x"], 5), 2);
});
