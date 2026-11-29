import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";

/** Everything is open to crawlers except the search results (any filter combination is a new URL), `/random` and the old v1 `/browse`. */
export default function robots(): MetadataRoute.Robots {
  const site = (process.env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/search", "/da/search", "/random", "/da/random", "/browse", "/da/browse"] },
    sitemap: `${site}/sitemap.xml`,
  };
}
