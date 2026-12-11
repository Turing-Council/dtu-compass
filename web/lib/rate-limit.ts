// Interim per-client rate limit for the Explore (/search) and planner server functions (SEC-03). The API only sees the web server's
// address for these calls, so its own per-IP limit can't tell students apart; until the web forwards a trusted
// client IP to the API (issue #74), the web limits them itself.
// shortcut: in memory, per process (each replica has its own buckets); fine at one or two web replicas.
// Pure functions (the caller owns the Map), no framework imports: tested in tests/rate-limit.test.mjs.

export type Bucket = { tokens: number; at: number };
export const MAX_KEYS = 10_000;

/**
 * Token bucket: `perMinute` points, refilled continuously. Takes `cost` points from `key`'s bucket and says
 * whether the call may go ahead. The Map is kept in least-recently-used order and holds at most MAX_KEYS buckets:
 * the oldest are evicted (an evicted client simply starts again with a full bucket).
 */
export function take(buckets: Map<string, Bucket>, key: string, cost: number, perMinute: number, now: number): boolean {
  const b = buckets.get(key) ?? { tokens: perMinute, at: now };
  b.tokens = Math.min(perMinute, b.tokens + ((now - b.at) / 60_000) * perMinute);
  b.at = now;
  buckets.delete(key); // re-insert: Map order is the LRU order
  buckets.set(key, b);
  for (const oldest of buckets.keys()) {
    if (buckets.size <= MAX_KEYS) break;
    buckets.delete(oldest);
  }
  if (b.tokens < cost) return false;
  b.tokens -= cost;
  return true;
}

/**
 * The key to limit a caller by, or null when the caller can't be told apart from others.
 * - `trusted`: a header set by the CDN (production: `cf-connecting-ip`). Set it only where the origin is reachable
 *   through the CDN alone (02-architecture §9.1, the Cloudflare Tunnel), or clients could forge it.
 * - `trustedProxy`: our own reverse proxy appends the address it saw to X-Forwarded-For, so its rightmost entry is
 *   real; everything left of it came from the client.
 * - Neither: Next.js doesn't give server functions the socket address. It only fills X-Forwarded-For with it when
 *   the request has none, and keeps a client-sent one, so no header can be trusted: null (one shared bucket).
 */
export function clientKey(get: (name: string) => string | null, trusted?: string, trustedProxy?: boolean): string | null {
  if (trusted) return get(trusted)?.trim() || null;
  if (trustedProxy) return get("x-forwarded-for")?.split(",").at(-1)?.trim() || null;
  return null;
}

/** IPv4 or IPv6 address → [bits, version], or null. IPv4-mapped IPv6 (::ffff:1.2.3.4) counts as IPv4. */
function parse(ip: string): [bigint, 4 | 6] | null {
  const v4 = ip.replace(/^::ffff:/i, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v4)) {
    const parts = v4.split(".").map(Number);
    return parts.every((p) => p <= 255) ? [parts.reduce((n, p) => (n << BigInt(8)) | BigInt(p), BigInt(0)), 4] : null;
  }
  if (!/^[0-9a-f:]+$/i.test(ip) || ip.split("::").length > 2) return null;
  const [head, tail] = ip.includes("::") ? ip.split("::") : [ip, undefined];
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
  return [groups.reduce((n, g) => (n << BigInt(16)) | BigInt(parseInt(g, 16)), BigInt(0)), 6];
}

/** Is `ip` inside one of the comma-separated CIDRs (e.g. DTU's egress ranges, `192.38.64.0/18,2001:878::/32`)? */
export function inCidrs(ip: string | null, cidrs: string | undefined): boolean {
  const addr = ip ? parse(ip) : null;
  if (!addr || !cidrs) return false;
  return cidrs.split(",").some((cidr) => {
    const [net, len] = cidr.trim().split("/");
    const base = parse(net);
    if (!base || base[1] !== addr[1]) return false;
    const width = addr[1] === 4 ? 32 : 128;
    const bits = len === undefined ? width : Number(len);
    if (!Number.isInteger(bits) || bits < 0 || bits > width) return false;
    const shift = BigInt(width - bits);
    return addr[0] >> shift === base[0] >> shift;
  });
}

/**
 * Headers that hand the API the visitor's address (issue #74): `X-Client-IP` plus the shared secret that makes the API
 * believe it. Empty when there is no secret (feature off) or no trusted client key.
 */
export function forwardHeaders(key: string | null, secret: string | undefined): Record<string, string> {
  return key && secret ? { "x-client-ip": key, "x-internal-auth": secret } : {};
}
