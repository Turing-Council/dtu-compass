// Reports errors caught by the error boundaries (error.tsx, global-error.tsx) to Sentry (OPS-03, ADR-009).
// The SDK is loaded with import(), so it stays out of first-load JS (PERF-03); with Sentry off nothing is requested.
const reported = new WeakSet<object>();
let sdk: Promise<typeof import("@sentry/nextjs")> | undefined;

/** The `<meta name="sentry">` that app/layout.tsx renders while SENTRY_DSN is set; null when Sentry is off. */
export const sentryMeta = () => document.querySelector<HTMLMetaElement>('meta[name="sentry"]');

/** The lazy SDK chunk. One import site, shared with instrumentation-client.ts, so the bundler emits one loader. */
export const loadSentry = () => (sdk ??= import("@sentry/nextjs"));

/** Sends `error` once. `load` is a seam for tests. The client options (instrumentation-client.ts) scrub it (PRIV-02). */
export function reportError(error: unknown, load: () => Promise<{ captureException: (e: unknown) => unknown }> = loadSentry) {
  if (!sentryMeta()) return;
  if (typeof error === "object" && error) {
    if (reported.has(error)) return;
    reported.add(error);
  }
  // init() runs in instrumentation-client.ts, which requested the chunk first; a failed load must not break the error UI.
  load().then((s) => s.captureException(error), () => {});
}
