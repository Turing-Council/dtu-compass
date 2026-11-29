import * as Sentry from "@sentry/nextjs";

// Sentry is off without SENTRY_DSN (OPS-03). Nothing uses the edge runtime, so there is no edge config.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.SENTRY_DSN) await import("./sentry.server.config");
}

// Errors in server components, route handlers and the proxy; a no-op while the SDK isn't initialised.
export const onRequestError = Sentry.captureRequestError;
