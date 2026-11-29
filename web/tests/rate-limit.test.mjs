import { test } from "node:test";
import assert from "node:assert/strict";
import { clientKey, forwardHeaders, inCidrs, MAX_KEYS, take } from "../lib/rate-limit.ts";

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

test("take: bounded, evicting the least recently used bucket", () => {
  const b = new Map();
  take(b, "busy", 5, 10, 0);
  for (let i = 0; i < MAX_KEYS; i++) {
    take(b, `ip${i}`, 1, 10, 0);
    if (i % 1000 === 0) take(b, "busy", 0, 10, 0); // keeps "busy" recent
  }
  assert.equal(b.size, MAX_KEYS);
  assert.equal(b.has("busy"), true); // kept, with its spent points
  assert.equal(b.get("busy").tokens, 5);
  assert.equal(b.has("ip0"), false); // the oldest went first
});

test("clientKey: the CDN header only when configured, our proxy's XFF entry only when configured, else none", () => {
  const h = (o) => (n) => o[n] ?? null;
  const headers = h({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "198.51.100.1, 10.0.0.2" });
  assert.equal(clientKey(headers, "cf-connecting-ip"), "203.0.113.9");
  assert.equal(clientKey(headers, undefined, true), "10.0.0.2"); // the entry our proxy appended, not the client's
  assert.equal(clientKey(headers), null); // a client-sent cf-connecting-ip or XFF is never trusted
  assert.equal(clientKey(h({}), "cf-connecting-ip"), null);
});

test("inCidrs: IPv4, IPv6 and mapped addresses", () => {
  const dtu = "192.38.64.0/18, 2001:878::/32";
  assert.equal(inCidrs("192.38.100.7", dtu), true);
  assert.equal(inCidrs("::ffff:192.38.64.1", dtu), true);
  assert.equal(inCidrs("192.38.128.1", dtu), false);
  assert.equal(inCidrs("2001:878:200::1", dtu), true);
  assert.equal(inCidrs("2001:879::1", dtu), false);
  assert.equal(inCidrs("10.0.0.1", "10.0.0.1"), true); // a bare address is a /32
  assert.equal(inCidrs("not-an-ip", dtu), false);
  assert.equal(inCidrs(null, dtu), false);
  assert.equal(inCidrs("192.38.100.7", undefined), false);
  assert.equal(inCidrs("192.38.100.7", "192.38.64.0/99"), false);
});

test("forwardHeaders: only with both a client key and the secret", () => {
  assert.deepEqual(forwardHeaders("1.2.3.4", "s"), { "x-client-ip": "1.2.3.4", "x-internal-auth": "s" });
  assert.deepEqual(forwardHeaders("1.2.3.4", undefined), {}); // feature off
  assert.deepEqual(forwardHeaders("1.2.3.4", ""), {});
  assert.deepEqual(forwardHeaders(null, "s"), {}); // untrusted caller: the API falls back to our address
});
