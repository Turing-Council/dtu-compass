// Compiles the token file with the Tailwind of the repo, and measures contrast again from the CSS text itself.
// Needs web/node_modules (pnpm install in web/). Run from any folder: node docs/design/figma-work/figma/csscheck/check-css.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const root = fileURLToPath(new URL("../../../../../", import.meta.url)), web = root + "web/";
const { compile } = createRequire(web + "node_modules/.pnpm/node_modules/_.js")("@tailwindcss/node");
const css = readFileSync(root + "docs/design/2026-12-23-compass-tokens.css", "utf8");
const c = await compile(`@import "tailwindcss";\n${css}`, { base: web, onDependency() {} });
const names = [...css.matchAll(/--color-([\w-]+):/g)].map((m) => m[1]);
const sizes = [...new Set([...css.matchAll(/--text-([a-z-]+?)(?:--[\w-]+)?:/g)].map((m) => m[1]))];
const want = [...names.map((n) => `bg-${n}`), ...sizes.map((s) => `text-${s}`), "shadow-low", "shadow-mid", "shadow-high", "rounded-xs", "rounded-sm", "rounded-md", "rounded-lg", "rounded-xl", "rounded-2xl", "font-sans", "font-heading", "font-mono", "max-w-content", "max-w-reading", "ease-out", "h-(--control-md)", "duration-(--duration-fast)", "px-(--gutter)"];
const out = c.build(want);
const esc = (s) => "." + s.replace(/[()]/g, "\\$&");
const missing = want.filter((w) => !out.includes(esc(w) + " {"));
const clash = sizes.filter((s) => names.includes(s)); // text-card would be a colour and a size: only the colour is built
console.log(want.length, "utilities asked,", missing.length, "missing:", missing.join(" "));
console.log("text sizes:", sizes.join(" "), "| same name as a colour:", clash.join(" ") || "none");
for (const s of ["text-title", "shadow-mid", "bg-good-surface", "max-w-reading", "font-heading"]) console.log(out.slice(out.indexOf(esc(s) + " {")).split("}")[0].replace(/\s+/g, " ") + "}");
// contrast from the CSS text
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), lum = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16))).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0), cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const block = (sel) => { const i = css.indexOf(sel); return css.slice(css.indexOf("{", i) + 1, css.indexOf("\n}", i)); };
const read = (txt) => Object.fromEntries([...txt.matchAll(/--([\w-]+):\s*(light-dark\((#\w+),\s*(#\w+)\)|var\(--([\w-]+)\));/g)].map((m) => [m[1], m[5] ? { ref: m[5] } : { light: m[3], dark: m[4] }]));
const base = read(block(":root,\n.scheme-light"));
const P = [["foreground", "background card muted accent bad-surface", 7], ["muted-foreground", "background card muted accent bad-surface", 4.5], ["secondary-foreground", "muted", 4.5], ["primary-foreground", "primary primary-hover bad", 4.5], ["inverse-foreground", "inverse", 4.5], ["footer-foreground", "footer", 4.5], ["footer-strong", "footer", 7], ["footer-accent", "footer", 3], ["good-on-inverse", "inverse", 4.5], ["bad-on-inverse", "inverse primary-foreground", 3], ["link", "background card muted accent bad-surface", 4.5], ["good-text", "good-surface card background", 4.5], ["bad-text", "bad-surface card background", 4.5], ["check-text", "check-surface card", 4.5], ["input", "card background", 3], ["primary", "card background", 3], ["ring", "card background", 3], ["good", "card", 3], ["bad", "card bad-surface", 3], ["chart-fail", "card", 3], ["chart-normal", "card", 3], ...["programme", "foundation", "elective", "thesis"].map((k) => ["cat-" + k, "card muted", 3])];
let n = 0, bad = 0;
for (const p of ["campus", "evergreen", "signal", "harbour", "plum"]) { const T = p === "campus" ? base : { ...base, ...read(block(`[data-palette="${p}"],`)) }; const val = (k, m) => (T[k].ref ? val(T[k].ref, m) : T[k][m]); for (const m of ["light", "dark"]) for (const [f, bs, min] of P) for (const b of bs.split(" ")) { n++; const r = cr(val(f, m), val(b, m)); if (r < min) { bad++; console.log("LOW", p, m, f, "on", b, r.toFixed(2)); } } }
console.log(n, "pairs measured from the CSS,", bad, "too low");
assert.equal(missing.length + clash.length + bad, 0);
