import { api } from "@/lib/api/client";

const pick = <T,>(xs: readonly T[]): T | undefined => xs[Math.floor(Math.random() * xs.length)];

const go = (location: string) =>
  new Response(null, { status: 307, headers: { Location: location, "Cache-Control": "no-store" } });

/**
 * "Surprise me" (SRCH-10): redirect to a random current course. search_courses has no random sort or
 * offset, so this picks a random department, then a random course from its first page.
 * shortcut: not uniform over courses (small departments win more often); upgrade when the API offers a random sort.
 */
export async function GET() {
  try {
    const info = await api.datasetInfo();
    const dept = pick(info.departments);
    let page = await api.searchCourses({ departments: dept ? [dept.code] : undefined, limit: 50 });
    if (page.items.length === 0) page = await api.searchCourses({ limit: 50 });
    const course = pick(page.items);
    if (course) return go(`/course/${encodeURIComponent(course.code)}`);
  } catch {
    // API unavailable: fall through to the search page, which explains.
  }
  return go("/search");
}
