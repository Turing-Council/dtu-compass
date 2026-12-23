// Does today's app still get all its classes and variables after the swap described in the header of the token file?
// Needs web/node_modules (pnpm install in web/). Run from any folder: node docs/design/figma-work/figma/csscheck/trial.mjs
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { globSync, readFileSync } from "node:fs";
const root = fileURLToPath(new URL("../../../../../", import.meta.url)), web = root + "web/";
const require = createRequire(web + "node_modules/.pnpm/node_modules/_.js");
const { compile } = require("@tailwindcss/node"), { Scanner } = require("@tailwindcss/oxide");
const today = readFileSync(web + "app/globals.css", "utf8"), tokens = readFileSync(root + "docs/design/2026-12-23-compass-tokens.css", "utf8");
const cut = (s, start, keep = "") => { const i = s.indexOf(start); if (i < 0) throw new Error("not found: " + start); let d = 0, j = s.indexOf("{", i); for (; j < s.length; j++) { if (s[j] === "{") d++; if (s[j] === "}" && --d === 0) break; } return s.slice(0, i) + keep + s.slice(j + 1); };
let next = cut(today, ":root {\n  color-scheme", ":root {\n  color-scheme: light dark;\n}");
next = cut(next, ":root,\n.scheme-light,\n.scheme-dark {");
next = cut(next, "@theme inline {"); next = cut(next, "@theme {"); next = cut(next, "@utility label-mono {");
next = next.replace('@import "./motion.css";', '@import "./motion.css";\n' + tokens);
const cands = new Scanner({ sources: ["app", "components", "lib"].map((d) => ({ base: web + d, pattern: "**/*.{ts,tsx,css}", negated: false })) }).scan();
const build = async (css) => (await compile(css, { base: web + "app/", onDependency() {} })).build(cands);
const [a, b] = [await build(today), await build(next)];
const cls = (s) => new Set([...s.matchAll(/^\s*\.((?:\\.|[\w-])+)/gm)].map((m) => m[1].replace(/\\/g, "")));
const A = cls(a), B = cls(b); const lost = [...A].filter((x) => !B.has(x));
console.log(cands.length, "words read,", A.size, "classes today,", B.size, "after, lost:", lost.length, lost.join(" "));
const defs = new Set([...b.matchAll(/(?:^|[\s{;])(--[\w-]+)\s*:/g)].map((m) => m[1]).concat([...b.matchAll(/@property (--[\w-]+)/g)].map((m) => m[1])));
const src = cands.join(" ") ; const used = new Set([...b.matchAll(/var\((--[\w-]+)(?=\s*\))/g)].map((m) => m[1]));
const defA = new Set([...a.matchAll(/(?:^|[\s{;])(--[\w-]+)\s*:/g)].map((m) => m[1]));
console.log("used in the new css without a value:", [...used].filter((v) => !defs.has(v) && defA.has(v)).join(" ") || "none");
const code = ["app/**/*.tsx", "components/**/*.tsx", "lib/**/*.ts"].flatMap((g) => globSync(g, { cwd: web })).map((f) => [f, readFileSync(web + f, "utf8")]);
const miss = new Map(); for (const [f, t] of code) for (const m of t.matchAll(/var\((--[\w-]+)/g)) if (defA.has(m[1]) && !defs.has(m[1])) miss.set(m[1], [...(miss.get(m[1]) ?? []), f]);
console.log("used in the code without a value:", miss.size ? [...miss].map(([k, v]) => k + " in " + [...new Set(v)].join(", ")).join("; ") : "none");
