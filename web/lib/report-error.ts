// Reports errors caught by the error boundaries (error.tsx) to Sentry (OPS-03, ADR-009).
// The SDK is loaded with import(), so it stays out of first-load JS (PERF-03); with Sentry off nothing is requested.
const reported = new WeakSet<object>();
let sdk: Promise<{ captureException: (e: unknown) => unknown }> | undefined;

/** Starts the lazy SDK, once. Called by instrumentation-client.ts only when `<meta name="sentry">` is present.
 * `load` must import the SDK and call `init` before it resolves, so a report made while the chunk downloads is captured after init.
 * The promise is the "Sentry is on" flag, not the meta, which an error boundary may unmount. */
export const loadSentry = <T extends { captureException: (e: unknown) => unknown }>(load: () => Promise<T>) => (sdk ??= load()) as Promise<T>;

/** Sends a client render error once. The client options (instrumentation-client.ts) scrub it (PRIV-02). */
export function reportError(error: unknown) {
  if (!sdk) return;
  // A digest marks a Server Component error, already captured on the server (onRequestError).
  if (typeof error === "object" && error) {
    if ((error as { digest?: string }).digest || reported.has(error)) return;
    reported.add(error);
  }
  // A failed load must not break the error UI.
  sdk.then((s) => s.captureException(error), () => {});
}
