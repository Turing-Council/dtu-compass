import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanBasket, cleanEntries, matchBand, reasons } from "../lib/discover.ts";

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

test("matchBand is relative to the best score, never raw cosine", () => {
  assert.equal(matchBand(0.9, 0.9), 0);
  assert.equal(matchBand(0.86, 0.9), 1);
  assert.equal(matchBand(0.8, 0.9), 2);
  assert.equal(matchBand(0.3, 0.6), 2); // another model's range, same rule
  assert.equal(matchBand(0.59, 0.6), 0);
  assert.equal(matchBand(0.5, 0), 2);
  assert.equal(matchBand(-0.1, 0.5), 2);
});

test("reasons: positive inputs, largest first, shares summing to about 100", () => {
  const r = reasons(
    [
      { source: "text", code: null, contribution: 0.2 },
      { source: "course", code: "02105", contribution: 0.6 },
      { source: "course", code: "01005", contribution: -0.05 },
    ],
    0.75,
  );
  assert.deepEqual(r.map((x) => [x.code, x.pct]), [["02105", 75], [null, 25]]);
  assert.deepEqual(reasons([], 0.5), []);
});
