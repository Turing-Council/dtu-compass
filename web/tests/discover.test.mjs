import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanBasket, cleanEntries, isWeak, rankBand, reasons, WEAK_TOP_SCORE } from "../lib/discover.ts";

test("cleanBasket keeps code-shaped strings, upper-cased, unique, at most 20", () => {
  assert.deepEqual(cleanBasket(["02105", "ku181", "KU181", "", "../x", 5, null, "a".repeat(11)]), ["02105", "KU181"]);
  assert.equal(cleanBasket(Array.from({ length: 30 }, (_, i) => String(10000 + i))).length, 20);
  assert.deepEqual(cleanBasket("02105"), []);
});

test("cleanEntries drops malformed pairs and bounds sizes", () => {
  assert.deepEqual(cleanEntries([["lang", "English"], ["lang", "Danish"], ["x"], [1, "y"], "z"]), { lang: ["English", "Danish"] });
  assert.equal(cleanEntries([["interests", "a".repeat(5000)]]).interests[0].length, 2000);
  assert.deepEqual(cleanEntries({}), {});
});

test("rankBand says where a course sits in the list, by rank only", () => {
  assert.deepEqual([1, 2, 5, 6, 20, 41].map(rankBand), [0, 1, 1, 2, 2, 2]);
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
