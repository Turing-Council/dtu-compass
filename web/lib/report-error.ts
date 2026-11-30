// Reports errors caught by the error boundaries (error.tsx, global-error.tsx) to Sentry (OPS-03, ADR-009).
// The SDK is loaded with import(), so it stays out of first-load JS (PERF-03); with Sentry off nothing is requested.
const reported = new WeakSet<object>();
let sdk: Promise<Pick<typeof import("@sentry/nextjs"), "init" | "captureException" | "captureRouterTransitionStart">> | undefined;

/** Starts the lazy SDK chunk, once. Called by instrumentation-client.ts only when `<meta name="sentry">` is present;
 * `load` is a seam for tests. Its promise is the "Sentry is on" flag, since global-error.tsx replaces the layout that owns the meta. */
export const loadSentry = (load: () => NonNullable<typeof sdk> = () => import("@sentry/nextjs")) => (sdk ??= load());

/** Sends a client render error once. The client options (instrumentation-client.ts) scrub it (PRIV-02). */
export function reportError(error: unknown) {
  if (!sdk) return;
  // A digest marks a Server Component error, already captured on the server (onRequestError).
  if (typeof error === "object" && error) {
    if ((error as { digest?: string }).digest || reported.has(error)) return;
    reported.add(error);
  }
  // init() runs in instrumentation-client.ts, whose .then is registered first; a failed load must not break the error UI.
  sdk.then((s) => s.captureException(error), () => {});
}
