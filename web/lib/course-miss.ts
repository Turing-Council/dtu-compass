// No framework imports: used by proxy.ts and lib/api/client.ts, and loaded by node:test.

export type CourseMiss = {
  suggestions?: { code: string; title_en?: string | null; title_da?: string | null }[];
  available_years?: string[];
};

/**
 * Is this API answer "that course (or year) doesn't exist"? Only get_courses' own error counts: status 404
 * with `code: "course_not_found"` (AGT-09 error body). Any other 404 or 422, a routing 404 from the wrong
 * `API_URL` or an API version mismatch, or a body that isn't JSON is a fault, not a missing course: the caller
 * must let it become a 5xx, so a misconfiguration is never turned into 404s a CDN would cache.
 * Returns the suggestions and the years that exist (trimmed), or null.
 */
export function readCourseMiss(status: number, body: unknown): CourseMiss | null {
  if (status !== 404 || typeof body !== "object" || body === null) return null;
  const { code, not_found } = body as { code?: unknown; not_found?: unknown };
  if (code !== "course_not_found") return null;
  const first = (Array.isArray(not_found) ? not_found[0] : undefined) as CourseMiss | undefined;
  return { suggestions: first?.suggestions?.slice(0, 5), available_years: first?.available_years?.slice(0, 12) };
}
