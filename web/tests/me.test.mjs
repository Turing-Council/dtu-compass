import assert from "node:assert/strict";
import test from "node:test";
import { getMe, getWaiting } from "../lib/me.ts";

const answer = (status, body) => {
  const r = new Response(body, { status });
  globalThis.fetch = async () => r;
  return r;
};

test("an answer that says no is read to the end too: an unread one keeps the request open", async () => {
  let r = answer(404, '{"code":"not_found"}');
  assert.equal(await getMe(), undefined);
  assert.equal(r.bodyUsed, true);
  r = answer(401, '{"code":"signed_out"}');
  assert.equal(await getWaiting(), 0);
  assert.equal(r.bodyUsed, true);
});

test("no answer, or one that is not JSON, counts as signed out and is asked again", async () => {
  answer(502, "<html>");
  assert.equal(await getMe(), undefined);
  globalThis.fetch = async () => Promise.reject(new TypeError("offline"));
  assert.equal(await getMe(), undefined);
  answer(200, '{"user":{"display_name":"Ada"}}');
  assert.deepEqual(await getMe(), { user: { display_name: "Ada" } });
});
