import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The project's own files a file imports, types left out. */
function imports(file) {
  const found = readFileSync(file, "utf8").matchAll(/^\s*(?:import|export)\s(?!type\b)[^;]*?from\s+"([@.][^"]+)"/gm);
  return [...found].flatMap(([, to]) => {
    const path = to.startsWith("@/") ? join(root, to.slice(2)) : join(dirname(file), to);
    return ["", ".ts", ".tsx"].map((end) => path + end).filter((p) => /\.tsx?$/.test(p) && existsSync(p));
  });
}

/** How `start` brings lib/utils.ts (tailwind-merge, 27 KB gzip) into the browser: the files on the way, or null. */
function wayToMerge(start) {
  const seen = new Set();
  const todo = [[start, false, []]];
  while (todo.length) {
    const [file, above, way] = todo.pop();
    const inBrowser = above || /^"use client"/m.test(readFileSync(file, "utf8").slice(0, 400));
    // A server function stays on the server; the browser gets only its address.
    if (/^"use server"/m.test(readFileSync(file, "utf8").slice(0, 400))) continue;
    if (seen.has(`${file} ${inBrowser}`)) continue;
    seen.add(`${file} ${inBrowser}`);
    const here = [...way, relative(root, file)];
    if (inBrowser && file === join(root, "lib/utils.ts")) return here;
    for (const next of imports(file)) todo.push([next, inBrowser, here]);
  }
  return null;
}

test("what every page loads, and /search, does not bring the class merger into the browser (PERF-03)", () => {
  for (const file of ["app/layout.tsx", "app/(site)/layout.tsx", "app/(site)/error.tsx", "app/not-found.tsx", "app/global-error.tsx", "app/(search)/layout.tsx", "app/(search)/search/page.tsx", "app/(search)/search/error.tsx", "components/site-header.tsx", "components/site-footer.tsx"])
    assert.equal(wayToMerge(join(root, file)), null, file);
  // The home page too: its cards have a bookmark and a menu button (the menus themselves are chunks of their own).
  for (const file of ["app/(home)/page.tsx", "components/save-button.tsx"]) assert.equal(wayToMerge(join(root, file)), null, file);
  // The search itself works: a window needs the merger.
  assert.deepEqual(wayToMerge(join(root, "components/ui/dialog.tsx"))?.at(-1), "lib/utils.ts");
});
