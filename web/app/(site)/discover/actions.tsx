"use server";

// Server functions for /discover. The browser can't reach the API (API_URL is server-side and the CSP allows
// only 'self'), so these call the registry tools from the web server, like every page does (AGT-13).
// POST bodies, so the basket and pasted studieplan text never end up in URLs or CDN logs. Every input is untrusted.
import { api } from "@/lib/api/client";
import { cleanBasket, cleanEntries } from "@/lib/discover";
import { getI18n } from "@/lib/i18n-server";
import { DiscoverResults } from "./results";

export type Picked = { code: string; title: string | null };

/** recommend_courses for the basket and the form's fields, rendered on the server (the client ships no result markup). */
export async function recommend(basket: unknown, entries: unknown) {
  return <DiscoverResults basket={cleanBasket(basket)} params={cleanEntries(entries)} />;
}

/** Autocomplete: search_courses in `auto` mode (code and title matching only, never the embedding model). */
export async function suggest(query: unknown): Promise<Picked[]> {
  const q = typeof query === "string" ? query.trim().slice(0, 100) : "";
  if (!q) return [];
  const { locale } = await getI18n();
  try {
    const res = await api.searchCourses({ query: q, mode: "auto", limit: 8 });
    return res.items.map((c) => ({ code: c.code, title: (locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? null }));
  } catch {
    return [];
  }
}

/** REC-06: the course codes in text pasted from studieplan.dtu.dk (parse_study_planner_text), with their titles. */
export async function importPaste(text: unknown): Promise<Picked[]> {
  if (typeof text !== "string" || !text.trim()) return [];
  const { locale } = await getI18n();
  const parsed = await api.parseStudyPlannerText(text.slice(0, 20000)); // a failure reaches the client as "couldn’t reach"
  const codes = cleanBasket(parsed.items.map((i) => i.code));
  if (codes.length === 0) return [];
  const found = await api.getCourses({ codes, detail: "summary" }).catch(() => null);
  const titles = new Map(found?.courses.map((c) => [c.code, (locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? null]));
  return codes.map((code) => ({ code, title: titles.get(code) ?? null }));
}
