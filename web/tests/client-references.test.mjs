// A server component that imports a non-component value (a string, an object) from a "use client" module
// gets a client reference, not the value: the client resolves it only once that module's chunk has loaded.
// Rendered during hydration before then, the element suspends; in <head> that made React mis-hydrate the
// whole document under CPU load (#147: THEME_SCRIPT, React error #418). Such values belong in a plain module.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const web = new URL("..", import.meta.url).pathname;
const isClient = (src) => /^\s*["']use client["']/.test(src);
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
const resolve = (spec) => [".ts", ".tsx", "/index.ts", "/index.tsx"].map((ext) => join(web, spec.slice(2) + ext)).find((p) => existsSync(p));

test("server code imports only components from client modules", () => {
  const bad = [];
  for (const file of [...files(join(web, "app")), ...files(join(web, "components")), ...files(join(web, "lib"))]) {
    const src = readFileSync(file, "utf8");
    if (isClient(src)) continue;
    for (const [, names, spec] of src.matchAll(/^import\s+(?!type\b)\{([^}]*)\}\s+from\s+"(@\/[^"]+)"/gm)) {
      const target = resolve(spec);
      if (!target || !isClient(readFileSync(target, "utf8"))) continue;
      for (const name of names.split(",").map((n) => n.trim().split(/\s+as\s+/)[0])) {
        if (name && !name.startsWith("type ") && !/^[A-Z][a-z]/.test(name)) bad.push(`${file.slice(web.length)}: ${name} from ${spec}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});
