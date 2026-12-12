import type { MetadataRoute } from "next";
import { api } from "@/lib/api/client";
import { localePath, LOCALES } from "@/lib/i18n";

// Rendered per request like every page.
export const dynamic = "force-dynamic";

const SITE = (process.env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
const PAGES = ["/", "/search", "/plan", "/about", "/faq", "/methodology", "/data", "/privacy", "/connect", "/help"];
const MAX_PAGES = 100; // 100 × 50 = 5,000 courses: well above the ~1,750 there are, and a stop if a cursor ever loops
const TTL_MS = 60 * 60 * 1000;

/** One entry per URL in each language, each pointing at its twin (hreflang). */
function entry(path: string, lastModified?: Date): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(LOCALES.map((l) => [l, `${SITE}${localePath(l, path)}`]));
  return LOCALES.map((l) => ({ url: `${SITE}${localePath(l, path)}`, lastModified, alternates: { languages } }));
}

async function allCourses(): Promise<MetadataRoute.Sitemap> {
  const courses: MetadataRoute.Sitemap = [];
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await api.searchCourses({ sort: "code", limit: 50, cursor });
    const d = page.data_as_of;
    const modified = [d.info, d.grades, d.evals].filter((x): x is string => !!x).sort().at(-1);
    for (const c of page.items) courses.push(...entry(`/course/${c.code}`, modified ? new Date(modified) : undefined));
    if (!page.next_cursor) break;
    cursor = page.next_cursor;
  }
  return courses;
}

// Building the course list takes about 35 search_courses calls, and /sitemap.xml isn't under the CDN's cache
// rule (/course/*, /templates/*, /p/*), so a crawler hit must not repeat them. The list is kept in this process
// for an hour, and for as long as the published release stays the same (get_dataset_info is one cheap call).
// shortcut: per process, not shared between replicas; fine for a file only crawlers fetch.
let cached: { release: number; at: number; courses: MetadataRoute.Sitemap } | null = null;

/** SEO: the static pages and every current course (search_courses, 50 per page by cursor). Discontinued courses are left out. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticPages = PAGES.flatMap((p) => entry(p));
  try {
    const { release_id: release } = await api.datasetInfo();
    if (!cached || cached.release !== release || Date.now() - cached.at > TTL_MS) {
      cached = { release, at: Date.now(), courses: await allCourses() };
    }
    return [...staticPages, ...cached.courses];
  } catch {
    // API unavailable: the last list if there is one (a stale sitemap beats none), else just the static pages.
    return [...staticPages, ...(cached?.courses ?? [])];
  }
}
