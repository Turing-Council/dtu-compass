// Sentry options shared by the server and browser SDKs (OPS-03, PRIV-02). No runtime @sentry import here:
// instrumentation-client.ts imports this statically, so it must stay tiny (PERF-03).
import type { BrowserOptions, NodeOptions } from "@sentry/nextjs";

const DENY = ["forwarded", "-ip", "remote-", "via", "-user"]; // client addresses and identities
// Plan links (#v1.…, the whole plan), share slugs (/s/…) and webhook paths; the same pattern as the api.
const SECRET = /((?:#|%23)v1\.)[\w-]+|(\/s\/)(?!\[)[^/?#"\s]+|(\/api\/webhooks\/)[^?#"\s]+/g;

/** Redacts secrets in every string of an event or span, in place, and returns the same object. */
export function scrub<T>(value: T): T {
  if (typeof value === "string") return value.replace(SECRET, (_, a, b, c) => `${a ?? b ?? c}[redacted]`) as T;
  if (value && typeof value === "object") for (const k in value) value[k] = scrub(value[k]);
  return value;
}

export const PRIVACY = {
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpBodies: [],
    httpHeaders: { request: { deny: DENY }, response: { deny: DENY } },
    urlQueryParams: { deny: DENY },
    stackFrameVariables: false,
    databaseQueryData: false,
  },
  beforeSend: scrub,
  beforeSendSpan: scrub,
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
