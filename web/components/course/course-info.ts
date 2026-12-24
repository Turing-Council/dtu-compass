import { api, ApiError, type Schemas } from "@/lib/api/client";
import { whenParts } from "@/lib/format";
import type { I18n, Locale } from "@/lib/i18n";

/** What the page says about another course it links to: its name, when it runs, or that it has no page. */
export type Other = { title: string; detail: string | null; gone: boolean; /** "BSc", "MSc", "PhD" */ level?: string; lang?: "en" | "da" };
/** By code. A code that DTU's catalogue does not have (an old one) is not in it. Null while the names are on their way. */
export type Others = Map<string, Other> | null;

/** The title in the viewer's language, falling back to the other one: Danish shows `title_da` first (UX-04). */
export const pick = (locale: Locale, en?: string | null, da?: string | null) => (locale === "da" ? (da ?? en) : (en ?? da)) ?? null;
/** A short last word ("1", "II") stays with the word before it. */
export const keepEnd = (title: string) => title.replace(/ (\S{1,3})$/, "\u00a0$1");

/** Names and times for the courses a page links to: one batch call. Never rejects. */
export async function othersFor(codes: string[], i18n: I18n): Promise<NonNullable<Others>> {
  const unique = [...new Set(codes)].slice(0, 100);
  if (unique.length === 0) return new Map();
  try {
    const res = await api.getCourses({ codes: unique, detail: "summary" });
    return new Map(res.courses.map((c) => [c.code, about(c, i18n)]));
  } catch (e) {
    // None of them exists, or the call failed: then they are links without a name.
    if (e instanceof ApiError && e.body?.code === "course_not_found") return new Map();
    return new Map(unique.map((code) => [code, { title: "", detail: null, gone: false }]));
  }
}

/** "Autumn, Tue 8–12, in Danish" */
function about(c: Schemas["CourseOut"], { t, locale, parts, label }: I18n): Other {
  const words = t.coursePage;
  const { periods, time } = whenParts(c, parts, true);
  const danish = c.languages.length > 0 && !c.languages.includes("English") ? words.inDanish : null;
  return {
    title: keepEnd(pick(locale, c.title_en, c.title_da) ?? c.code),
    detail: c.discontinued ? words.oldCode : [periods, time, danish].filter(Boolean).join(", "),
    gone: c.discontinued,
    level: c.levels.map(label).join(", "),
  };
}
