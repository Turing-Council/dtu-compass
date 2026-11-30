import { test } from "node:test";
import assert from "node:assert/strict";
import { RELEASE_TAGGED_SOURCES, RELEASE_TAG_HEADERS } from "../lib/cdn.ts";

test("the release cache tag goes on course and template pages, English and Danish", () => {
  assert.deepEqual(RELEASE_TAGGED_SOURCES, ["/course/:path*", "/da/course/:path*", "/templates/:path*", "/da/templates/:path*"]);
  for (const h of RELEASE_TAG_HEADERS) assert.deepEqual(h.headers, [{ key: "Cache-Tag", value: "release" }]);
});

test("per-user and share routes are never tagged", () => {
  for (const s of RELEASE_TAGGED_SOURCES) assert.doesNotMatch(s, /^\/(da\/)?(plan|s|p|api|search)\b/);
});
