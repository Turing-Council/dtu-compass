import type { NextConfig } from "next";

// Baseline security headers (SEC-07). The strict Content-Security-Policy (SEC-01) waits for an ADR on
// hashes vs nonces for Next's inline scripts on CDN-cached pages; `frame-ancestors` is safe already.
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
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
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

export default nextConfig;
