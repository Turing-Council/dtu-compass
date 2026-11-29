import type { MetadataRoute } from "next";
import { api } from "@/lib/api/client";
import { localePath, LOCALES } from "@/lib/i18n";

// Rendered per request like every page; the CDN caches /sitemap.xml (02-architecture §4.6).
export const dynamic = "force-dynamic";

const SITE = (process.env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
const PAGES = ["/", "/about", "/faq", "/methodology", "/data", "/privacy", "/connect"];
const MAX_PAGES = 100; // 100 × 50 = 5,000 courses: well above the ~1,750 there are, and a stop if a cursor ever loops

/** One entry per URL in each language, each pointing at its twin (hreflang). */
function entry(path: string, lastModified?: Date): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(LOCALES.map((l) => [l, `${SITE}${localePath(l, path)}`]));
  return LOCALES.map((l) => ({ url: `${SITE}${localePath(l, path)}`, lastModified, alternates: { languages } }));
}

/** SEO: the static pages and every current course (search_courses, 50 per page by cursor). Discontinued courses are left out. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const courses: MetadataRoute.Sitemap = [];
  try {
    let cursor: string | undefined;
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await api.searchCourses({ sort: "code", limit: 50, cursor });
      const d = page.data_as_of;
      const modified = [d.info, d.grades, d.evals].filter((x): x is string => !!x).sort().at(-1);
      for (const c of page.items) courses.push(...entry(`/course/${c.code}`, modified ? new Date(modified) : undefined));
      if (!page.next_cursor) break;
      cursor = page.next_cursor;
    }
  } catch {
    // API unavailable: the static pages still go out, and crawlers retry later.
  }
  return [...PAGES.flatMap((p) => entry(p)), ...courses];
}
