// Interim per-client rate limit for the /discover server functions (SEC-03). The API only sees the web server's
// address for these calls, so its own per-IP limit can't tell students apart; until the web forwards a trusted
// client IP to the API (issue #74), the web limits them itself.
// shortcut: in memory, per process (each replica has its own buckets); fine at one or two web replicas.
// Pure functions (the caller owns the Map), no framework imports: tested in tests/rate-limit.test.mjs.

export type Bucket = { tokens: number; at: number };
const MAX_KEYS = 10_000;

/**
 * Token bucket: `perMinute` points, refilled continuously. Takes `cost` points from `key`'s bucket and says
 * whether the call may go ahead. `buckets` is pruned of idle (full) entries when it grows past MAX_KEYS.
 */
export function take(buckets: Map<string, Bucket>, key: string, cost: number, perMinute: number, now: number): boolean {
  if (buckets.size > MAX_KEYS) {
    for (const [k, b] of buckets) if (now - b.at > 60_000) buckets.delete(k);
    if (buckets.size > MAX_KEYS) buckets.clear(); // under a flood of distinct addresses, start over rather than grow
  }
  const b = buckets.get(key) ?? { tokens: perMinute, at: now };
  b.tokens = Math.min(perMinute, b.tokens + ((now - b.at) / 60_000) * perMinute);
  b.at = now;
  buckets.set(key, b);
  if (b.tokens < cost) return false;
  b.tokens -= cost;
  return true;
}

/**
 * The client's address. `trusted` names a header set by the CDN (e.g. `cf-connecting-ip`); set it only where the
 * origin is reachable through the CDN alone (02-architecture §9.1: the Cloudflare Tunnel), or clients could forge
 * it. Otherwise the last X-Forwarded-For entry: the peer the nearest proxy saw, or the socket address Next.js
 * fills in when there is no proxy.
 */
export function clientIp(get: (name: string) => string | null, trusted?: string): string {
  const fromCdn = trusted ? get(trusted)?.trim() : undefined;
  if (fromCdn) return fromCdn;
  return get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}
