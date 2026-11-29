// The display thresholds come from get_dataset_info (#76), so the text on /methodology and the behaviour of the UI
// change together. The UI side (change a published threshold -> the page renders differently) is e2e/thresholds.spec.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DATASET } from "../e2e/fixtures.ts";
import { FALLBACK_THRESHOLDS, parseThresholds, THRESHOLDS_TTL_MS, thresholdsFresh } from "../lib/thresholds.ts";

const formula = (name, value) => ({ thresholds: [{ name, value }] });

test("the thresholds are read from the published formulas", () => {
  assert.deepEqual(parseThresholds(DATASET.formulas), { minShareN: 5, smallSample: 30, fewResponses: 10 });
  assert.deepEqual(parseThresholds([formula("MIN_SHARE_N", 8), formula("SMALL_SAMPLE", 50), formula("FEW_RESPONSES", 20)]), {
    minShareN: 8,
    smallSample: 50,
    fewResponses: 20,
  });
});

test("a value the API doesn't publish (or publishes unusably) falls back, the others still apply", () => {
  assert.deepEqual(parseThresholds(undefined), FALLBACK_THRESHOLDS);
  assert.deepEqual(parseThresholds([]), FALLBACK_THRESHOLDS);
  assert.deepEqual(parseThresholds([formula("SMALL_SAMPLE", 40), formula("MIN_SHARE_N", 0), formula("FEW_RESPONSES", Number.NaN)]), {
    ...FALLBACK_THRESHOLDS,
    smallSample: 40,
  });
});

test("cached thresholds are kept for the same release and a limited time", () => {
  const c = { release: 7, at: 1000 };
  assert.equal(thresholdsFresh(c, 7, 1000 + THRESHOLDS_TTL_MS - 1), true);
  assert.equal(thresholdsFresh(c, 7, 1000 + THRESHOLDS_TTL_MS), false); // an API deploy can change a cut-off without a new release
  assert.equal(thresholdsFresh(c, 8, 1001), false); // a new release
  assert.equal(thresholdsFresh(null, 7, 1001), false);
});

test("every formula id prefix is a methodology section", async () => {
  const { METHODOLOGY_PROSE } = await import("../lib/methodology.ts");
  const sections = new Set(METHODOLOGY_PROSE.en.map((s) => s.id.replace("-", "_")));
  for (const f of DATASET.formulas) assert.ok(sections.has(f.id.split(".")[0]), f.id);
});
