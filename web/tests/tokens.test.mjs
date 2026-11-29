// WCAG 2.2 AA check of every text/background token pair in app/globals.css (UX-01),
// plus the Turing Council brand contrast rules. Run: `pnpm test` (node:test, no dependencies).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const tokens = {};
for (const [, name, light, dark] of css.matchAll(
  /--([\w-]+):\s*light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/gi,
)) {
  tokens[name] = { light: light.toLowerCase(), dark: dark.toLowerCase() };
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = 4.5; // body text, AA
const UI = 3; // non-text: focus ring, input borders, chart marks (1.4.11)

// [foreground token, background token, minimum ratio]
const pairs = [
  ...["background", "card", "popover", "muted", "secondary", "accent"].map((bg) => ["foreground", bg, TEXT]),
  ...["background", "card", "popover", "muted"].map((bg) => ["muted-foreground", bg, TEXT]),
  ["card-foreground", "card", TEXT],
  ["popover-foreground", "popover", TEXT],
  ["primary-foreground", "primary", TEXT],
  ["secondary-foreground", "secondary", TEXT],
  ["accent-foreground", "accent", TEXT],
  ["link", "background", TEXT],
  ["link", "card", TEXT],
  // Status colours are markers (dots, borders), not text.
  ...["success", "warning", "destructive"].flatMap((fg) => [
    [fg, "background", UI],
    [fg, "card", UI],
  ]),
  // Focus ring on every surface a focusable element can sit on.
  ...["background", "card", "popover", "muted", "secondary"].map((bg) => ["ring", bg, UI]),
  ["input", "background", UI],
  ["input", "card", UI],
  ["chart-bar", "card", UI],
  ["chart-fail", "card", UI],
  ["chart-bar", "background", UI],
  ["chart-fail", "background", UI],
  ["chart-pass", "card", UI],
  ["chart-pass", "background", UI],
];

test("all tokens in the pair list are defined with light-dark()", () => {
  for (const [fg, bg] of pairs) {
    assert.ok(tokens[fg], `--${fg} missing`);
    assert.ok(tokens[bg], `--${bg} missing`);
  }
});

for (const scheme of ["light", "dark"]) {
  for (const [fg, bg, min] of pairs) {
    test(`${scheme}: --${fg} on --${bg} >= ${min}:1`, () => {
      const ratio = contrast(tokens[fg][scheme], tokens[bg][scheme]);
      assert.ok(ratio >= min, `${tokens[fg][scheme]} on ${tokens[bg][scheme]} is ${ratio.toFixed(2)}:1`);
    });
  }
}

// Spec §5 #18: Pass (pass/fail), the 7-step bars and fail never share a tone, in either scheme.
for (const scheme of ["light", "dark"]) {
  test(`${scheme}: chart-bar, chart-pass and chart-fail are three different colours`, () => {
    const tones = ["chart-bar", "chart-pass", "chart-fail"].map((t) => tokens[t][scheme]);
    assert.equal(new Set(tones).size, 3, tones.join(", "));
  });
}

// Brand book: blue and purple never as text on navy; orange, green and lilac never as text on white.
const BLUE_PURPLE = ["#2f3eea", "#79238e"];
const ORANGE_GREEN_LILAC = ["#fc7634", "#1fd082", "#c3c6ec"];
const textTokens = [...new Set(pairs.filter(([, , min]) => min === TEXT).map(([fg]) => fg))];

test("brand rule: no blue/purple text in dark, no orange/green/lilac text in light", () => {
  for (const t of textTokens) {
    assert.ok(!BLUE_PURPLE.includes(tokens[t].dark), `--${t} uses blue/purple on navy`);
    assert.ok(!ORANGE_GREEN_LILAC.includes(tokens[t].light), `--${t} uses orange/green/lilac on white`);
  }
});

// Header, footer and hero are navy in both themes (scheme-dark): their focus ring is the dark value.
test("focus ring on navy regions (scheme-dark) >= 3:1 on navy and navy 700", () => {
  for (const navy of ["#030f4f", "#17225d"]) {
    const ratio = contrast(tokens.ring.dark, navy);
    assert.ok(ratio >= UI, `ring ${tokens.ring.dark} on ${navy} is ${ratio.toFixed(2)}:1`);
  }
});

test("cn (lib/utils.ts) knows every type-scale size defined in globals.css", () => {
  const utils = readFileSync(new URL("../lib/utils.ts", import.meta.url), "utf8");
  const sizes = [...css.matchAll(/--text-([a-z0-9]+):/g)].map((m) => m[1]);
  assert.ok(sizes.length >= 6);
  for (const size of new Set(sizes)) assert.match(utils, new RegExp(`"${size}"`), `add "${size}" to cn in lib/utils.ts`);
});

test("contrast() matches known WCAG values", () => {
  assert.equal(contrast("#000000", "#ffffff").toFixed(0), "21");
  assert.equal(contrast("#ffffff", "#ffffff"), 1);
});
