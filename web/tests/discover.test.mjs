import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanBasket, isWeak, mostLike, reasons, takeFor, WEAK_TOP_SCORE } from "../lib/discover.ts";

test("cleanBasket keeps code-shaped strings, upper-cased, unique, at most 20", () => {
  assert.deepEqual(cleanBasket(["02105", "ku181", "KU181", "", "../x", 5, null, "a".repeat(11)]), ["02105", "KU181"]);
  assert.equal(cleanBasket(Array.from({ length: 30 }, (_, i) => String(10000 + i))).length, 20);
  assert.deepEqual(cleanBasket("02105"), []);
});

test("isWeak below the documented threshold", () => {
  assert.equal(isWeak(WEAK_TOP_SCORE - 0.01), true);
  assert.equal(isWeak(WEAK_TOP_SCORE), false);
});

test("reasons: positive inputs, largest first, shares of the whole, the rest counted", () => {
  const r = reasons(
    [
      { source: "text", code: null, contribution: 0.2 },
      { source: "course", code: "02105", contribution: 0.6 },
      { source: "course", code: "01005", contribution: -0.05 },
    ],
    0.75,
  );
  assert.deepEqual(r.top.map((x) => [x.code, x.pct]), [["02105", 75], [null, 25]]);
  assert.equal(r.more, 0);
  const many = reasons(Array.from({ length: 6 }, (_, i) => ({ source: "course", code: `0000${i}`, contribution: 0.1 })), 0.6);
  assert.deepEqual([many.top.length, many.more, many.top[0].pct], [3, 3, 17]);
  assert.deepEqual(reasons([], 0.5), { top: [], more: 0 });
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
