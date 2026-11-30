// Sentry options shared by the server and browser SDKs (OPS-03, PRIV-02). No runtime @sentry import here:
// instrumentation-client.ts imports this statically, so it must stay tiny (PERF-03).
import type { BrowserOptions, NodeOptions } from "@sentry/nextjs";

const DENY = ["forwarded", "-ip", "remote-", "via", "-user"]; // client addresses and identities
// Plan links (#v1.…, the whole plan), share slugs (/s/…) and webhook paths; the same pattern as the api.
const SECRET = /((?:#|%23)v1\.)[\w-]+|(\/s\/)(?!\[)[^/?#"\s]+|(\/api\/webhooks\/)[^?#"\s]+/g;

// Query values (names stay) can hold free text, e.g. the search box: in any URL inside a string, and in a bare query
// string under these keys. Matches the api (backend/dtuca/api/observability.py).
const QUERY = /([?&][^=&?#"\s]+=)[^&#"\s]*/g;
const BARE_QUERY = /(^|&)([^=&?#"\s]+=)[^&#"\s]*/g;
const QUERY_KEYS = new Set(["query_string", "url.query", "http.query"]);

/** Redacts secrets and query values in every string of an event or span, in place, and returns the same object. */
export function scrub<T>(value: T, key?: string): T {
  if (typeof value === "string") {
    const s = value.replace(SECRET, (_, a, b, c) => `${a ?? b ?? c}[redacted]`).replace(QUERY, "$1[Filtered]");
    return (key && QUERY_KEYS.has(key) ? s.replace(BARE_QUERY, "$1$2[Filtered]") : s) as T;
  }
  // `{ value }` inside a query key (span attributes) is still that key.
  if (value && typeof value === "object") for (const k in value) value[k] = scrub(value[k], k === "value" ? key : k);
  return value;
}

export const PRIVACY = {
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpBodies: [],
    httpHeaders: { request: { deny: DENY }, response: { deny: DENY } },
    urlQueryParams: false,
    stackFrameVariables: false,
    databaseQueryData: false,
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
  },
  beforeSend: (event) => scrub(event),
  beforeSendSpan: (span) => scrub(span),
} satisfies BrowserOptions & NodeOptions;

/** SENTRY_TRACES_SAMPLE_RATE as a number in [0, 1]; anything else is the default 0.01. */
export function tracesSampleRate(v: string | undefined): number {
  const n = Number(v);
  return v?.trim() && n >= 0 && n <= 1 ? n : 0.01; // "" and " " are unset, not Number("") = 0
}

/** The browser SDK's runtime options as JSON for `<meta name="sentry">`, or null when Sentry is off (no SENTRY_DSN). */
export function browserConfig(env: Record<string, string | undefined> = process.env): string | null {
  if (!env.SENTRY_DSN) return null;
  return JSON.stringify({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT || "production",
    tracesSampleRate: tracesSampleRate(env.SENTRY_TRACES_SAMPLE_RATE),
  });
}

/** Browser init options: privacy, the runtime config and the same-origin tunnel (CSP connect-src 'self', ADR-002). */
export function clientOptions(cfg: BrowserOptions): BrowserOptions {
  return { ...PRIVACY, ...cfg, tunnel: true };
}
