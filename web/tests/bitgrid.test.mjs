import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RAMPS, ROWS, bitgridSvg, fileName } from "../scripts/bitgrid.mjs";

test("bit-grid SVGs in public/brand are up to date (run: node scripts/bitgrid.mjs)", () => {
  for (const line of Object.keys(RAMPS)) {
    for (const rows of ROWS) {
      const file = readFileSync(new URL(`../public/brand/${fileName(line, rows)}`, import.meta.url), "utf8");
      assert.equal(file, bitgridSvg(line, rows), fileName(line, rows));
    }
  }
});
