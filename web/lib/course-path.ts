// The addresses of a course page: /course/02451, /course/02451/evaluations, /course/02451/2024-2025/evaluations. Used by
// proxy.ts, which answers 404 for the rest, and by the page's links. Pure: no framework imports; tests/course-path.test.mjs.

export const COURSE_TABS = ["overview", "evaluations", "prerequisites", "official"] as const;
export type CourseTab = (typeof COURSE_TABS)[number];

const YEAR = /^\d{4}-\d{4}$/;
export const isYear = (s: string): boolean => YEAR.test(s);
/** The overview has no name in the address: /course/02451/overview is no page. */
export const isTab = (s: string): s is Exclude<CourseTab, "overview"> => s !== "overview" && (COURSE_TABS as readonly string[]).includes(s);

/**
 * What stands behind the code in the address, or null when it is no address of a course page.
 * One part that is not a tab is taken for a year, also a wrong one: "that year doesn't exist" is a better answer than a
 * page about nothing. Next's share image (/course/02451/opengraph-image-1abc) belongs to the course.
 */
export function readCoursePath(rest: readonly string[]): { year?: string; tab: CourseTab } | null {
  const [first = "", second, ...more] = rest;
  if (more.length > 0) return null;
  if (second === undefined) {
    if (!first || first.startsWith("opengraph-image")) return { tab: "overview" };
    return isTab(first) ? { tab: first } : { year: first, tab: "overview" };
  }
  return isYear(first) && isTab(second) ? { year: first, tab: second } : null;
}

/** The address without the language. `year` only for a year that is not the newest. */
export const coursePath = (code: string, tab: CourseTab = "overview", year?: string): string => ["/course", code, year, tab === "overview" ? undefined : tab].filter(Boolean).join("/");

/** `?year=2024-2025` of older links: the year is a part of the path now. Null when there is nothing to change. */
export function yearFromQuery(rest: readonly string[], year: string | null): string[] | null {
  const at = readCoursePath(rest);
  return year && isYear(year) && at && !at.year ? [year, ...rest.filter(Boolean)] : null;
}

/** Parts that had a `#name` on the one long course page and stand on a tab of their own now. */
const MOVED: Record<string, CourseTab> = { evaluations: "evaluations", terms: "evaluations", before: "prerequisites", official: "official" };

/** The tab an old `#name` leads to, or null when the overview still has the part. */
export const tabOfHash = (hash: string): CourseTab | null => (Object.hasOwn(MOVED, hash.replace(/^#/, "")) ? MOVED[hash.replace(/^#/, "")] : null);
