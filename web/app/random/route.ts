import { api } from "@/lib/api/client";

const go = (location: string) =>
  new Response(null, { status: 307, headers: { Location: location, "Cache-Control": "no-store" } });

/** "Surprise me" (SRCH-10): redirect to a random current course (search_courses sort=random, a fresh seed). */
export async function GET() {
  try {
    const seed = Math.floor(Math.random() * 2 ** 32);
    const [course] = (await api.searchCourses({ sort: "random", seed, limit: 1 })).items;
    if (course) return go(`/course/${encodeURIComponent(course.code)}`);
  } catch {
    // API unavailable: fall through to the search page, which explains.
  }
  return go("/search");
}
