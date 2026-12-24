// Where the site's shell leads (header, top bar, tab bar, menus, footer), in one place. Pure: no framework imports, no
// texts (those come from lib/i18n.ts); tested in tests/nav.test.mjs.

/** Compare is in the shell. `false` takes it out of the header, the menus and the footer; the page itself stays. */
export const COMPARE_IN_NAV = true;

export const GITHUB = "https://github.com/Turing-Council/dtu-compass";

export type Section = "courses" | "plan" | "compare" | "saved";
export const SECTION_PATH: Record<Section, string> = { courses: "/search", plan: "/plan", compare: "/compare", saved: "/saved" };

/** The header's links. Saved stands apart, on the right with its number. */
export const HEADER_SECTIONS: Section[] = COMPARE_IN_NAV ? ["courses", "plan", "compare"] : ["courses", "plan"];
export const FOOTER_SECTIONS: Section[] = [...HEADER_SECTIONS, "saved"];
/** The tab bar on phones and tablets. */
export const TAB_SECTIONS = ["courses", "plan", "saved"] as const satisfies Section[];

/** "/da/plan" → "/plan", "/da" → "/". */
export const unprefixed = (path: string) => path.replace(/^\/da(?=\/|$)/, "") || "/";

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
/** proxy.ts answers a missing course with this page under the course's own URL: the server sees this path, the browser
 *  the course's, and both must draw the same header. */
const MISSING = "/course-not-found";

/** The section a page belongs to (`aria-current`), or null: info pages, account, approvals. */
export function sectionOf(pathname: string): Section | null {
  const path = unprefixed(pathname);
  if (path === "/" || under(path, "/search") || under(path, "/course") || path === MISSING) return "courses";
  if (under(path, "/plan")) return "plan";
  if (under(path, "/compare")) return "compare";
  if (under(path, "/saved")) return "saved";
  return null;
}

/** Below 1024 px: a page one step down shows a way back in the top bar in place of the logo. */
export function backOf(pathname: string): "courses" | "plan" | null {
  const path = unprefixed(pathname);
  if (path.startsWith("/course/") || path === MISSING) return "courses";
  if (under(path, "/plan/import")) return "plan";
  return null;
}

/** The home page and the results have a big search field of their own, so the header shows none there. */
export function ownSearch(pathname: string): boolean {
  const path = unprefixed(pathname);
  return path === "/" || path === "/search";
}

/** The same page in the other language. */
export function inLocale(pathname: string, search: string, to: "en" | "da"): string {
  const path = unprefixed(pathname);
  return (to === "da" ? (path === "/" ? "/da" : `/da${path}`) : path) + (search ? `?${search}` : "");
}
