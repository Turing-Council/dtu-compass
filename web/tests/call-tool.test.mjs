// The way back after signing in (lib/call-tool.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { returnTo } from "../lib/call-tool.ts";

const at = (pathname, search = "", hash = "") => returnTo({ pathname, search, hash });

test("signing in leads back to the same search and the same part of the page (ACC-01)", () => {
  assert.equal(at("/search", "?q=robots&level=MSc"), "/search?q=robots&level=MSc");
  assert.equal(at("/plan", "", "#plan=acct:00000000-0000-4000-8000-0000000000c1"), "/plan#plan=acct:00000000-0000-4000-8000-0000000000c1");
  assert.equal(at("/course/00105", "", "#grades"), "/course/00105#grades");
});

test("a plan in a link stays in the browser, and what the api refuses as too long is left out", () => {
  assert.equal(at("/plan/import", "", "#v1.eJyrVi"), "/plan/import");
  assert.equal(at("/plan/import", "", `#${"a".repeat(80)}`), "/plan/import");
  assert.equal(at("/search", `?q=${"a".repeat(600)}`, "#x"), "/search");
});
