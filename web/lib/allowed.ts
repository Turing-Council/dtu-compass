import { headers } from "next/headers";
import { type Bucket, clientKey, inCidrs, take } from "./rate-limit";

// SEC-03, interim: the API sees only this server's address for these calls, so limit per client here (lib/rate-limit.ts;
// forwarding a trusted client IP to the API instead: issue #74). Configuration:
// - TRUSTED_CLIENT_IP_HEADER: production sets `cf-connecting-ip` (the origin is reachable through the tunnel only).
//   TRUSTED_PROXY=1 instead trusts the X-Forwarded-For entry our own proxy appends. With neither, every caller shares
//   one bucket (development, tests).
// - DISCOVER_ALLOWLIST_CIDRS: DTU's egress ranges skip the limit. Campus NAT puts hundreds of students behind one
//   address, so a per-IP cap there would block real use (SEC-03); the loose default below covers other shared networks.
// - DISCOVER_RATE_PER_MINUTE: points per client per minute, default 600. Reading the intent box costs 1; the search
//   panel 2 (read, then search); the personal rows 3 (up to three tool calls); a number in a filter menu 1; the course
//   under the home page's compass needle 1.
const PER_MINUTE = Number(process.env.DISCOVER_RATE_PER_MINUTE) || 600;
const bucket = new Map<string, Bucket>();
/** Takes `cost` points from this visitor; false when they are used up. */
export async function allowed(cost: number): Promise<boolean> {
  const h = await headers();
  const key = clientKey((n) => h.get(n), process.env.TRUSTED_CLIENT_IP_HEADER, !!process.env.TRUSTED_PROXY);
  if (inCidrs(key, process.env.DISCOVER_ALLOWLIST_CIDRS)) return true;
  return take(bucket, key ?? "shared", cost, PER_MINUTE, Date.now());
}
