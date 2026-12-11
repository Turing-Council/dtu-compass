import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";

/**
 * Everything is open to crawlers except search results (any query or filter combination is a new URL), `/random` and the
 * old v1 `/browse`. The bare Explore page (`/search`, no query string) is crawlable: it is in the sitemap. `/search?` is
 * a prefix rule, so it matches every URL with a query string and not the page itself.
 */
export default function robots(): MetadataRoute.Robots {
  const site = (process.env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/search?", "/da/search?", "/random", "/da/random", "/browse", "/da/browse"] },
    sitemap: `${site}/sitemap.xml`,
  };
}
