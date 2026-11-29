import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // No cacheComponents: pages render per request with Next's caches off and the CDN as the only
  // cache (02-architecture §4.6), and notFound() runs before streaming starts, so 404s are real 404s.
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
