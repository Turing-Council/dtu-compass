// Adds the visitor's address to server-side API calls (SEC-03, issue #74), so the API's per-client limits see
// real clients instead of this server. Needs INTERNAL_API_SECRET (same value as the API's) and a trusted client
// key (see clientKey); without either nothing is added. The secret never leaves the server-to-API hop.
import { headers } from "next/headers";
import { clientKey, forwardHeaders } from "./rate-limit";

/** The forwarding headers for the browser request being served, or none outside a request (build, proxy). */
export async function clientIpHeaders(): Promise<Record<string, string>> {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) return {};
  try {
    const h = await headers();
    return forwardHeaders(clientKey((n) => h.get(n), process.env.TRUSTED_CLIENT_IP_HEADER, !!process.env.TRUSTED_PROXY), secret);
  } catch {
    return {};
  }
}
