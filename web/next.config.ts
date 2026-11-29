import type { NextConfig } from "next";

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
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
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

export default nextConfig;
