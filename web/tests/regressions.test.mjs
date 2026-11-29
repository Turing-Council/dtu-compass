// Regression tests for the v1 bugs of requirements §5 that are about the web UI (DQ-03): #8 and #18.
// The index is docs/parity/regressions.md. Run: `pnpm test` (node:test, no dependencies).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { percentShares } from "../lib/grades.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const chart = read("../components/grade-distribution.tsx");
const css = read("../app/globals.css");

test("bug08: the grade bars need no script file (v1's gradegraph.js was a 404)", () => {
  assert.ok(!/gradegraph|<script|next\/script/i.test(chart), "the chart is server-rendered SVG");
  // Sizes come from the counts in the component itself, and the shares always add up to 100.
  assert.match(chart, /height=\{`\$\{h\}%`\}/);
  assert.equal(percentShares([38, 61, 84, 52, 29, 21, 9]).reduce((s, n) => s + n, 0), 100);
});

// v1 gave Pass and 7 the same colour with colour as the only cue, and its labels were transparent. Here
// every bar carries a text label, the 7-step bars are solid, Pass of a pass/fail group is green and dotted,
// and failing bars are orange-brown and hatched (UX-01: colour never carries the grade). The rendered check is the e2e test `bug18`.
test("bug18: failing grades differ from passing ones, and the percentage labels are visible", () => {
  const token = (name) => css.match(new RegExp(`--${name}:\\s*light-dark\\((#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})\\)`, "i"));
  const [, barLight, barDark] = token("chart-bar");
  const [, failLight, failDark] = token("chart-fail");
  assert.notEqual(barLight, failLight);
  assert.notEqual(barDark, failDark);
  const [, passLight, passDark] = token("chart-pass"); // Pass of a pass/fail group: its own tone too (§5 #18)
  assert.ok(new Set([barLight, passLight, failLight]).size === 3 && new Set([barDark, passDark, failDark]).size === 3);
  assert.match(chart, /b\.fail \? "stroke-chart-fail" : b\.pass \? "stroke-chart-pass" : "fill-chart-bar"/); // fail and pass bars: own colour...
  assert.match(chart, /fill=\{b\.fail \? `url\(#\$\{hatch\}\)` : b\.pass \? `url\(#\$\{dots\}\)`/); // ...and a pattern: colour is not the only signal
  assert.ok(!/transparent|opacity-0|invisible/.test(chart), "labels must not be transparent");
});
