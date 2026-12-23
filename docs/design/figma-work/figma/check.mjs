import { MODES, TOKENS, VALUES } from "./tokens.mjs";
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (h) => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const P = [ // foreground, backgrounds, minimum
  ["text/main", ["surface/page", "surface/card", "surface/well", "press/tint", "bad/surface"], 7], ["text/second", ["surface/page", "surface/card", "surface/well", "press/tint", "bad/surface"], 4.5], ["text/tag", ["surface/well"], 4.5],
  ["text/on press", ["press/main", "press/hover", "bad/main"], 4.5], ["text/on inverse", ["surface/inverse"], 4.5], ["text/on footer", ["surface/footer"], 4.5], ["text/on footer strong", ["surface/footer"], 7], ["press/on footer", ["surface/footer"], 3], ["good/on inverse", ["surface/inverse"], 4.5], ["bad/on inverse", ["surface/inverse", "text/on press"], 3], ["press/text", ["surface/page", "surface/card", "surface/well", "press/tint", "bad/surface"], 4.5],
  ["good/text", ["good/surface", "surface/card", "surface/page"], 4.5], ["bad/text", ["bad/surface", "surface/card", "surface/page"], 4.5], ["check/text", ["check/surface", "surface/card"], 4.5],
  ["line/edge", ["surface/card", "surface/page"], 3], ["press/main", ["surface/card", "surface/page"], 3], ["good/main", ["surface/card"], 3], ["bad/main", ["surface/card", "bad/surface"], 3], ["data/fail", ["surface/card"], 3], ["data/normal", ["surface/card"], 3],
  ["degree/programme", ["surface/card", "surface/well"], 3], ["degree/foundation", ["surface/card", "surface/well"], 3], ["degree/electives", ["surface/card", "surface/well"], 3], ["degree/thesis", ["surface/card", "surface/well"], 3],
];
let bad = 0, n = 0;
for (const m of MODES) { const V = VALUES[m]; for (const [t] of TOKENS) if (!/^#[0-9A-F]{6}([0-9A-F]{2})?$/.test(V[t] ?? "")) { console.log("MISSING", m, t, V[t]); bad++; } for (const [f, bs, min] of P) for (const b of bs) { n++; const c = cr(V[f], V[b]); if (c < min) { bad++; console.log(`${m}: ${f} ${V[f]} on ${b} ${V[b]} = ${c.toFixed(2)} (needs ${min})`); } } }
console.log(`${n} pairs checked, ${bad} problems, ${TOKENS.length} tokens x ${MODES.length} modes`);
