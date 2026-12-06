// AGT-13, web half: every API path the web code calls is generated from the tool registry (so it is
// in openapi.json) or on an explicit allow-list with a reason (02-architecture §5.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const spec = JSON.parse(readFileSync(join(root, "openapi.json"), "utf8"));

/**
 * Non-registry endpoints the web calls today, with the reason. Only endpoints that exist: add one of
 * §5.3's (`/api/plan_version`, `/api/assistant`, `/auth`, ...) in the PR that first calls it.
 */
const ALLOWED = {
  "/v1/tools": "Registry metadata for the /connect tool list (AGT-12); generated from the registry, kept out of the OpenAPI schema",
  "/api/auth": "Web sign-in, sign-out and who-am-I (#87, dtuca/api/web_auth.py); session endpoints, not tools",
  "/api/assistant": "The built-in assistant's SSE turn (AGT-06, dtuca/api/assistant.py): a session endpoint, not a tool; the scan sees only its prefix",
};

function sources(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "node_modules" ? [] : sources(p);
    return /\.(ts|tsx)$/.test(f) && !f.endsWith(".d.ts") ? [p] : [];
  });
}

test("the web calls only registry-generated or allow-listed API paths", () => {
  const called = new Map();
  for (const dir of ["app", "components", "lib"]) {
    for (const file of sources(join(root, dir))) {
      // API paths appear as string or template literals: "/api/v1/x" or `${API_URL}/v1/tools`.
      for (const [, path] of readFileSync(file, "utf8").matchAll(/["'`}](\/(?:api|v1|auth)\/[\w/{}]*)/g)) {
        called.set(path, file.slice(root.length));
      }
    }
  }
  assert.ok(called.size > 0, "found no API calls: the scan is broken");
  for (const [path, file] of called) {
    const ok = path in spec.paths || Object.keys(ALLOWED).some((a) => path === a || path.startsWith(`${a}/`));
    assert.ok(ok, `${file} calls ${path}, which is neither in openapi.json nor allow-listed`);
  }
});
