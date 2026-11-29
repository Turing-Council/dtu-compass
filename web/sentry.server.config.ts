import * as Sentry from "@sentry/nextjs";
import { PRIVACY, tracesSampleRate } from "@/lib/sentry";

// Loaded by instrumentation.ts only when SENTRY_DSN is set. The release comes from SENTRY_RELEASE (web/Dockerfile).
Sentry.init({
  ...PRIVACY,
  dsn: process.env.SENTRY_DSN,
  environment: process.env.SENTRY_ENVIRONMENT || "production",
  tracesSampleRate: tracesSampleRate(process.env.SENTRY_TRACES_SAMPLE_RATE),
  // Serves the browser's same-origin tunnel (`tunnel: true` in lib/sentry.ts), so CSP stays connect-src 'self'.
  integrations: [Sentry.serveTunnelIntegration()],
  // The compose healthcheck hits /about every 10 s. Only the attribute form drops the server span on 11.20.0.
  ignoreSpans: [{ attributes: { "http.target": "/about" } }],
});
