import { test } from "node:test";
import assert from "node:assert/strict";
import { clientIp, take } from "../lib/rate-limit.ts";

test("take: a bucket of perMinute points, refilled over a minute, per key", () => {
  const b = new Map();
  for (let i = 0; i < 4; i++) assert.equal(take(b, "a", 3, 12, 0), true);
  assert.equal(take(b, "a", 3, 12, 0), false); // 12 points spent
  assert.equal(take(b, "b", 3, 12, 0), true); // another client has its own bucket
  assert.equal(take(b, "a", 3, 12, 10_000), false); // 2 points back after 10 s
  assert.equal(take(b, "a", 3, 12, 15_000), true); // 3 points back after 15 s
  assert.equal(take(b, "a", 1, 12, 10 * 60_000), true); // never more than the bucket size
  assert.equal(b.get("a").tokens, 11);
});

test("take: idle buckets are pruned when there are too many", () => {
  const b = new Map();
  for (let i = 0; i <= 10_000; i++) take(b, `ip${i}`, 1, 60, 0);
  take(b, "late", 1, 60, 120_000);
  assert.equal(b.size, 1);
});

test("clientIp: the CDN header only when trusted, else the nearest proxy's peer", () => {
  const h = (o) => (n) => o[n] ?? null;
  const headers = h({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "198.51.100.1, 10.0.0.2" });
  assert.equal(clientIp(headers, "cf-connecting-ip"), "203.0.113.9");
  assert.equal(clientIp(headers), "10.0.0.2"); // a client-sent cf-connecting-ip is ignored
  assert.equal(clientIp(h({})), "unknown");
});
