import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FAVICON, PNGS, SVGS } from "../scripts/brand-icons.mjs";
import { MARK } from "../lib/brand.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const pngSize = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)];

test("the committed SVG brand files match lib/brand.ts (run `node scripts/brand-icons.mjs`)", () => {
  for (const [path, svg] of Object.entries(SVGS)) assert.equal(read(path).toString(), svg, path);
});

test("every PNG icon has the size its name promises", () => {
  for (const [path, { size }] of Object.entries(PNGS)) assert.deepEqual(pngSize(read(path)), [size, size], path);
});

test("favicon.ico holds 16, 32 and 48 px", () => {
  const ico = read("app/favicon.ico");
  assert.equal(ico.readUInt16LE(4), FAVICON.length);
  FAVICON.forEach(({ size }, i) => {
    assert.equal(ico[6 + 16 * i], size);
    assert.deepEqual(pngSize(ico.subarray(ico.readUInt32LE(6 + 16 * i + 12))), [size, size]);
  });
});

test("the maskable icon keeps its ring inside the safe circle (80% of the width)", () => {
  const { size, mark } = PNGS["public/icon-maskable-512.png"];
  const outer = (mark / MARK.box) * (2 * MARK.ring.r + MARK.ring.width);
  assert.ok(outer < size * 0.8, `${outer} px`);
});

test("the site's share image is 1200 × 630, and both places give it the same alt text", () => {
  assert.deepEqual(pngSize(read("app/opengraph-image.png")), [1200, 630]);
  assert.ok(read("lib/seo.ts").includes(`alt: "${read("app/opengraph-image.alt.txt").toString().trim()}"`));
});
