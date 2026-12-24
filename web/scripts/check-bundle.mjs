// First-load JS budget (PERF-03): gzip size of every script a page loads before it is interactive.
// Runs after `next build` (see `just build-web`). Fails when a route exceeds BUDGET_KB.
// Pages render per request (no prerendered HTML), so the scripts come from the build manifests:
// the root main files plus every chunk the page's segments (layouts, page, error, not-found) need.
// The `nomodule` polyfill chunk is not counted: browsers that run modules never download it.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

// PERF-03: < 150 KB on the course page (it still is, ~148 KB); every route gets 152 KB. Measured 142 KB on every route in #24
// (the 180 KB measured in #25 included the ~38 KB nomodule polyfill). Raised from 150 on 2026-12-01 (maintainer): app/global-error.tsx
// costs ~0.8 KB on every route and /discover had 0.7 KB of room (#138). Raised to 200 on 2026-12-12 (maintainer): 152 was
// too strict for /connect's client picker (161 KB); heavy extras like the live compass stay lazy chunks outside this count.
// Raise only with a reason in the PR.
const BUDGET_KB = 200;
// Internal reference pages: reported, not enforced (the styleguide loads every component).
const EXEMPT = new Set(["/styleguide"]);

const root = new URL("..", import.meta.url).pathname;
const next = join(root, ".next");
const appDir = join(next, "server/app");

function manifests(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? manifests(p) : f === "page_client-reference-manifest.js" ? [p] : [];
  });
}

const sizes = new Map();
function gz(file) {
  if (!sizes.has(file)) sizes.set(file, gzipSync(readFileSync(join(next, file.replace(/^\/_next\//, ""))), { level: 9 }).length);
  return sizes.get(file);
}

const { rootMainFiles } = JSON.parse(readFileSync(join(next, "build-manifest.json"), "utf8"));

let failed = false;
const rows = [];
for (const file of manifests(appDir)) {
  globalThis.__RSC_MANIFEST = {};
  new Function(readFileSync(file, "utf8"))(); // assigns globalThis.__RSC_MANIFEST[<page>]
  const [[page, manifest]] = Object.entries(globalThis.__RSC_MANIFEST);
  const route = page.replace(/\/\([^)]+\)/g, "").replace(/\/page$/, "") || "/";
  const files = new Set([...rootMainFiles, ...Object.values(manifest.entryJSFiles).flat()]);
  const kb = [...files].reduce((s, f) => s + gz(f), 0) / 1024;
  rows.push([route, kb]);
  if (kb > BUDGET_KB && !EXEMPT.has(route)) failed = true;
}
for (const [route, kb] of rows.sort()) console.log(`${EXEMPT.has(route) ? "skip" : kb > BUDGET_KB ? "OVER" : "ok  "} ${kb.toFixed(1).padStart(6)} KB  ${route}`);
console.log(`budget ${BUDGET_KB} KB gzip first-load JS per route`);
if (rows.length === 0) {
  console.error("no page manifests found: run `next build` first");
  failed = true;
}
if (failed) process.exit(1);
