// WCAG 2.2 AA check of the text/background token pairs in app/tokens.css, in both themes (UX-01, UX-03).
// Run: `pnpm test` (node:test, no dependencies). Translucent tokens (#rrggbbaa) are composited over their surface first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8") + readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
// The Campus palette: everything but the [data-palette] blocks. An alias (`var(--x)`) takes the colours of its target.
const campus = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\[data-palette=[^{]*\{[^}]*\}/g, "");
const tokens = {};
for (const [, name, light, dark] of campus.matchAll(
  /--([\w-]+):\s*light-dark\(\s*(#[0-9a-f]{6}(?:[0-9a-f]{2})?)\s*,\s*(#[0-9a-f]{6}(?:[0-9a-f]{2})?)\s*\)/gi,
)) {
  tokens[name] = { light: light.toLowerCase(), dark: dark.toLowerCase() };
}
const aliases = Object.fromEntries([...campus.matchAll(/--([\w-]+):\s*var\(--([\w-]+)\);/g)].map(([, name, to]) => [name, to]));
for (const name of Object.keys(aliases)) {
  let to = name;
  for (let i = 0; i < 5 && !tokens[to] && aliases[to]; i++) to = aliases[to];
  if (tokens[to]) tokens[name] ??= tokens[to];
}

/** `top` (#rrggbb or #rrggbbaa) painted over the opaque `under`, as #rrggbb. */
function over(top, under) {
  const a = top.length === 9 ? parseInt(top.slice(7), 16) / 255 : 1;
  const ch = (h, i) => parseInt(h.slice(i, i + 2), 16);
  return "#" + [1, 3, 5].map((i) => Math.round(ch(top, i) * a + ch(under, i) * (1 - a)).toString(16).padStart(2, "0")).join("");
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

const SURFACES = ["background", "card", "muted", "accent", "bad-surface"];
const on = (fgs, bgs, min) => fgs.flatMap((fg) => bgs.map((bg) => [fg, bg, min]));

// [text or mark, surface, minimum ratio]: 7 what you read first, 4.5 text (AA), 3 marks, edges and big things (1.4.11)
const pairs = [
  ...on(["foreground"], SURFACES, 7),
  ...on(["muted-foreground"], SURFACES, 4.5),
  ...on(["secondary-foreground"], ["muted"], 4.5),
  ...on(["primary-foreground"], ["primary", "primary-hover", "bad"], 4.5),
  ...on(["inverse-foreground", "good-on-inverse"], ["inverse"], 4.5),
  ...on(["bad-on-inverse"], ["inverse", "primary-foreground"], 3),
  ...on(["footer-foreground"], ["footer"], 4.5),
  ...on(["footer-strong"], ["footer"], 7),
  ...on(["footer-accent"], ["footer"], 3),
  ...on(["link"], SURFACES, 4.5),
  ...on(["good-text"], ["good-surface", "card", "background"], 4.5),
  ...on(["bad-text"], ["bad-surface", "card", "background"], 4.5),
  ...on(["check-text"], ["check-surface", "card"], 4.5),
  ...on(["input", "primary", "ring"], ["card", "background"], 3),
  ...on(["good", "chart-fail", "chart-normal"], ["card"], 3),
  ...on(["bad"], ["card", "bad-surface"], 3),
  ...on(["cat-programme", "cat-foundation", "cat-elective", "cat-thesis"], ["card", "muted"], 3),
];

test("all tokens in the pair list are defined, with a light and a dark colour", () => {
  for (const [fg, bg] of pairs) {
    assert.ok(tokens[fg], `--${fg} missing`);
    assert.ok(tokens[bg], `--${bg} missing`);
  }
});

for (const scheme of ["light", "dark"]) {
  for (const [fg, bg, min] of pairs) {
    test(`${scheme}: --${fg} on --${bg} >= ${min}:1`, () => {
      const under = tokens[bg][scheme];
      const [f, b] = [over(tokens[fg][scheme], under), under];
      const ratio = contrast(f, b);
      assert.ok(ratio >= min, `${f} on ${b} is ${ratio.toFixed(2)}:1`);
    });
  }
}

test("theme-color: the browser's bar has the card's colour in each theme (UX-03)", async () => {
  const { THEME_COLORS, THEME_SCRIPT } = await import("../components/theme-script.ts");
  assert.equal(THEME_COLORS.light.toLowerCase(), tokens.card.light);
  assert.equal(THEME_COLORS.dark.toLowerCase(), tokens.card.dark);
  for (const hex of Object.values(THEME_COLORS)) assert.ok(THEME_SCRIPT.includes(hex));
  const manifest = JSON.parse(readFileSync(new URL("../public/site.webmanifest", import.meta.url), "utf8"));
  assert.equal(manifest.theme_color, THEME_COLORS.light);
  assert.equal(manifest.background_color, THEME_COLORS.light);
});

// A size that shares its name with a colour builds only the colour (Tailwind), so `text-card` would never set a size.
test("no text size has the name of a colour", () => {
  const colors = new Set([...css.matchAll(/--color-([a-z0-9-]+):/g)].map((m) => m[1]));
  const sizes = [...css.matchAll(/--text-([a-z0-9]+(?:-[a-z0-9]+)*):/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(sizes)].filter((s) => colors.has(s)), []);
});

test("cn (lib/utils.ts) knows every type-scale size defined in tokens.css", () => {
  const utils = readFileSync(new URL("../lib/utils.ts", import.meta.url), "utf8");
  const sizes = [...css.matchAll(/--text-([a-z0-9]+(?:-[a-z0-9]+)*):/g)].map((m) => m[1]);
  assert.ok(sizes.length >= 15);
  for (const size of new Set(sizes)) assert.match(utils, new RegExp(`"${size}"`), `add "${size}" to cn in lib/utils.ts`);
});

test("over() composites translucent colours", () => {
  assert.equal(over("#ffffff80", "#000000"), "#808080");
  assert.equal(over("#123456", "#ffffff"), "#123456");
});

test("contrast() matches known WCAG values", () => {
  assert.equal(contrast("#000000", "#ffffff").toFixed(0), "21");
  assert.equal(contrast("#ffffff", "#ffffff"), 1);
});
