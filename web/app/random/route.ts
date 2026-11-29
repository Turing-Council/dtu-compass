import type { NextRequest } from "next/server";
import { api } from "@/lib/api/client";
import { localePath } from "@/lib/i18n";

/** "Surprise me" (SRCH-10): redirect to a random current course (search_courses sort=random, a fresh seed). */
export async function GET(request: NextRequest) {
  const locale = request.headers.get("x-locale") === "da" ? "da" : "en"; // set by proxy.ts from /da/random
  const go = (path: string) =>
    new Response(null, { status: 307, headers: { Location: localePath(locale, path), "Cache-Control": "no-store" } });
  try {
    const seed = Math.floor(Math.random() * 2 ** 32);
    const [course] = (await api.searchCourses({ sort: "random", seed, limit: 1 })).items;
    if (course) return go(`/course/${encodeURIComponent(course.code)}`);
  } catch {
    // API unavailable: fall through to the search page, which explains.
  }
  return go("/search");
}
