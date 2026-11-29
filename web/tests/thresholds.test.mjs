// The web keeps its own copies of three display thresholds (until #76 reads them from the API). The text on
// /methodology comes from get_dataset_info.formulas, so a drift would state a number the UI doesn't apply.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DATASET } from "../e2e/fixtures.ts";

const fromApi = (name) => {
  const values = new Set(DATASET.formulas.flatMap((f) => f.thresholds).filter((t) => t.name === name).map((t) => t.value));
  assert.equal(values.size, 1, `${name} is in the fixture's formulas`);
  return [...values][0];
};
const inSource = (file, name) => Number(new RegExp(`const ${name} = (\\d+)`).exec(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"))?.[1]);

test("the web's display thresholds equal the published ones", () => {
  assert.equal(inSource("components/grade-distribution.tsx", "MIN_SHARE_N"), fromApi("MIN_SHARE_N"));
  assert.equal(inSource("components/sample-size.tsx", "SMALL_SAMPLE"), fromApi("SMALL_SAMPLE"));
  assert.equal(inSource("app/(site)/course/[code]/course-page.tsx", "FEW_VOTES"), fromApi("FEW_RESPONSES"));
});

test("every formula id prefix is a methodology section", async () => {
  const { METHODOLOGY_PROSE } = await import("../lib/methodology.ts");
  const sections = new Set(METHODOLOGY_PROSE.en.map((s) => s.id.replace("-", "_")));
  for (const f of DATASET.formulas) assert.ok(sections.has(f.id.split(".")[0]), f.id);
});
