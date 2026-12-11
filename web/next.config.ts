import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import { RELEASE_TAG_HEADERS } from "./lib/cdn";

// Baseline security headers (SEC-07). The full Content-Security-Policy is set per page in proxy.ts
// (ADR-002); this frame-ancestors-only policy is the fallback for anything the proxy skips. Where both
// apply, browsers enforce both, and this one only restricts framing.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // No cacheComponents: pages render per request with Next's caches off and the CDN as the only
  // cache (02-architecture §4.6), and notFound() runs before streaming starts, so 404s are real 404s.
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }, ...RELEASE_TAG_HEADERS];
  },
  // Explore (D5, I-4) is /search: /discover (the recommender until then) and v1's /recommender go there in one hop,
  // query string kept (Next passes it through), `/da` kept. These run before proxy.ts and the `/da` rewrite below.
  // v1's /browse maps its own filters (app/browse/route.ts), also straight to /search.
  async redirects() {
    return ["", "/da"].flatMap((da) =>
      ["/discover", "/recommender"].map((from) => ({ source: `${da}${from}`, destination: `${da}/search`, statusCode: 301 as const })),
    );
  },
  // Danish (`/da/…`) is served by the same routes as English: the prefix is stripped here, after proxy.ts
  // has read it to set the locale for the request (lib/i18n-server.ts). The URL stays as the visitor typed it.
  async rewrites() {
    return { beforeFiles: [{ source: "/da", destination: "/" }, { source: "/da/:path*", destination: "/:path*" }], afterFiles: [], fallback: [] };
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Sentry (OPS-03): source maps upload only with SENTRY_AUTH_TOKEN (web/Dockerfile build secret); the SDK runs only with SENTRY_DSN.
const config = withSentryConfig(nextConfig, {
  org: "turing-development-hub",
  project: "dtu-compass-web",
  authToken: process.env.SENTRY_AUTH_TOKEN,
  release: { name: process.env.SENTRY_RELEASE || undefined },
  telemetry: false,
});
// withSentryConfig sets clientTraceMetadata, which writes sentry-trace and baggage meta tags into every SSR page; on
// CDN-cached pages one trace would be shared by every viewer.
config.experimental = { ...config.experimental, clientTraceMetadata: [] };

export default config;
