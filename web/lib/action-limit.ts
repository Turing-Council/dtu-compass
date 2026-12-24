// SEC-03, interim, for server functions: the API sees only this server's address for them, so each client is limited
// here (lib/rate-limit.ts). The same settings as the search's server functions (app/(search)/search/actions.tsx).
import { headers } from "next/headers";
import { type Bucket, clientKey, inCidrs, take } from "./rate-limit";

const PER_MINUTE = Number(process.env.DISCOVER_RATE_PER_MINUTE) || 600;
const bucket = new Map<string, Bucket>();

/** False when this client has asked too often in the last minute. `cost`: about one point per call to the API. */
export async function allowed(cost: number): Promise<boolean> {
  const h = await headers();
  const key = clientKey((n) => h.get(n), process.env.TRUSTED_CLIENT_IP_HEADER, !!process.env.TRUSTED_PROXY);
  if (inCidrs(key, process.env.DISCOVER_ALLOWLIST_CIDRS)) return true;
  return take(bucket, key ?? "shared", cost, PER_MINUTE, Date.now());
}
