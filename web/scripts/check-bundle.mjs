// First-load JS budget (PERF-03): gzip size of every script each prerendered page references.
// Runs after `next build` (see `just build-web`). Fails when a route exceeds BUDGET_KB.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";

// Measured 180 KB on / after #25 (framework baseline: 171 KB on /_global-error) + 10 KB headroom.
// PERF-03 asks for < 150 KB on the course page; the framework baseline gap is tracked separately.
// Raise this only with a reason in the PR.
const BUDGET_KB = 190;
// Internal reference pages: reported, not enforced (the styleguide loads every component).
const EXEMPT = new Set(["/styleguide"]);

const root = new URL("..", import.meta.url).pathname;
const appDir = join(root, ".next/server/app");

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? htmlFiles(p) : p.endsWith(".html") ? [p] : [];
  });
}

const sizes = new Map();
function gz(src) {
  if (!sizes.has(src)) sizes.set(src, gzipSync(readFileSync(join(root, ".next", src.replace(/^\/_next\//, ""))), { level: 9 }).length);
  return sizes.get(src);
}

let failed = false;
const rows = [];
for (const file of htmlFiles(appDir)) {
  const html = readFileSync(file, "utf8");
  const srcs = new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]));
  const kb = [...srcs].reduce((s, src) => s + gz(src), 0) / 1024;
  const route = "/" + relative(appDir, file).replace(/(index)?\.html$/, "");
  rows.push([route, kb]);
  if (kb > BUDGET_KB && !EXEMPT.has(route)) failed = true;
}
for (const [route, kb] of rows.sort()) console.log(`${EXEMPT.has(route) ? "skip" : kb > BUDGET_KB ? "OVER" : "ok  "} ${kb.toFixed(1).padStart(6)} KB  ${route}`);
console.log(`budget ${BUDGET_KB} KB gzip first-load JS per route`);
if (failed) process.exit(1);
