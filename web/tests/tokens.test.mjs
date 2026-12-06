// WCAG 2.2 AA check of every text/background token pair in app/globals.css (UX-01),
// plus the Turing Council brand contrast rules. Run: `pnpm test` (node:test, no dependencies).
// Translucent tokens (#rrggbbaa: glass, hairlines, aurora) are composited over the canvas (--background) first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const tokens = {};
for (const [, name, light, dark] of css.matchAll(
  /--([\w-]+):\s*light-dark\(\s*(#[0-9a-f]{6}(?:[0-9a-f]{2})?)\s*,\s*(#[0-9a-f]{6}(?:[0-9a-f]{2})?)\s*\)/gi,
)) {
  tokens[name] = { light: light.toLowerCase(), dark: dark.toLowerCase() };
}

/** `top` (#rrggbb or #rrggbbaa) painted over the opaque `under`, as #rrggbb. */
function over(top, under) {
  const a = top.length === 9 ? parseInt(top.slice(7), 16) / 255 : 1;
  const ch = (h, i) => parseInt(h.slice(i, i + 2), 16);
  return "#" + [1, 3, 5].map((i) => Math.round(ch(top, i) * a + ch(under, i) * (1 - a)).toString(16).padStart(2, "0")).join("");
}

/** A token's colour as seen on the page: translucent ones over the canvas. */
const solid = (name, scheme) => over(tokens[name][scheme], tokens.background[scheme]);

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
  ...["background", "card", "popover", "muted", "secondary", "accent", "glass", "glass-hover", "surface-raised", "skeleton"].map((bg) => ["foreground", bg, TEXT]),
  ...["background", "card", "popover", "muted", "glass", "glass-hover", "surface-raised"].map((bg) => ["muted-foreground", bg, TEXT]),
  ["card-foreground", "card", TEXT],
  ["popover-foreground", "popover", TEXT],
  ["primary-foreground", "primary", TEXT],
  ["secondary-foreground", "secondary", TEXT],
  ["accent-foreground", "accent", TEXT],
  ["link", "background", TEXT],
  ["link", "card", TEXT],
  ["link", "glass", TEXT],
  // Status colours are markers (dots, borders), not text.
  ...["success", "warning", "destructive", "error"].flatMap((fg) => [
    [fg, "background", UI],
    [fg, "card", UI],
  ]),
  // Focus ring on every surface a focusable element can sit on.
  ...["background", "card", "popover", "muted", "secondary", "glass", "glass-hover", "surface-raised"].map((bg) => ["ring", bg, UI]),
  ["input", "background", UI],
  ["input", "card", UI],
  ["input", "glass", UI],
  ["chart-bar", "card", UI],
  ["chart-fail", "card", UI],
  ["chart-bar", "background", UI],
  ["chart-fail", "background", UI],
  ["chart-pass", "card", UI],
  ["chart-pass", "background", UI],
  ...["chart-bar-hi", "chart-bar-lo"].flatMap((fg) => [
    [fg, "card", UI],
    [fg, "background", UI],
  ]),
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
      const [f, b] = [over(tokens[fg][scheme], solid(bg, scheme)), solid(bg, scheme)];
      const ratio = contrast(f, b);
      assert.ok(ratio >= min, `${f} on ${b} is ${ratio.toFixed(2)}:1`);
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

// Light theme: glass is white like the card, so the pill edge (secondary button, ⌘K pill) is what shows the control.
test("light: --border-strong on --card, --glass and --background >= 3:1", () => {
  for (const bg of ["card", "glass", "background"]) {
    const ratio = contrast(tokens["border-strong"].light, solid(bg, "light"));
    assert.ok(ratio >= UI, `border-strong on ${bg}: ${ratio.toFixed(2)}:1`);
  }
});

// Worst case for glass text: a hovered glass card under the brightest part of the aurora.
for (const scheme of ["light", "dark"]) {
  test(`${scheme}: text stays AA on hovered glass over the aurora`, () => {
    for (const aurora of ["aurora-a", "aurora-b"]) {
      const bg = over(tokens["glass-hover"][scheme], over(tokens[aurora][scheme], tokens.background[scheme]));
      for (const fg of ["foreground", "muted-foreground"]) {
        const ratio = contrast(tokens[fg][scheme], bg);
        assert.ok(ratio >= TEXT, `--${fg} on glass over --${aurora}: ${ratio.toFixed(2)}:1`);
      }
    }
  });
}

test("over() composites translucent colours", () => {
  assert.equal(over("#ffffff80", "#000000"), "#808080");
  assert.equal(over("#123456", "#ffffff"), "#123456");
});

test("contrast() matches known WCAG values", () => {
  assert.equal(contrast("#000000", "#ffffff").toFixed(0), "21");
  assert.equal(contrast("#ffffff", "#ffffff"), 1);
});
