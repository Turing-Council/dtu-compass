"use server";

// Server functions for Explore (/search, I-4). The browser can't reach the API (API_URL is server-side and the CSP allows
// only 'self'), so these call the registry tools from the web server, like every page does (AGT-13). POST bodies, so the
// intent text, the plan and the basket never end up in URLs, CDN keys or logs (§5). Every input is untrusted.
import type { ReactNode } from "react";
import { hitTitle, whenLine } from "@/components/course-card";
import { CourseRowBody } from "@/components/course-row";
import { allowed } from "@/lib/allowed";
import { api, type CourseHit, getLimits, getThresholds, type SearchQuery } from "@/lib/api/client";
import { cleanBasket } from "@/lib/discover";
import { applyIntent, type IntentChip, keepChips } from "@/lib/explore";
import type { PartLabels } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import type { MetricLimits } from "@/lib/levels";
import { cutQuery, readKnownState, searchHref, type SearchState, toQuery } from "@/lib/search-params";
import { Cards, UnlockedRows } from "./cards";
import { firstWord, search, similar } from "./data";

export type Intent = { query: string | null; chips: IntentChip[]; unmatched: string[]; needsPlan: boolean };

/** The intent box (parse_search_intent): a sentence as filter chips plus the topic left over. Null: nothing to read, over the limit, or the API failed. */
export async function interpret(text: unknown): Promise<Intent | null> {
  const t = typeof text === "string" ? text.trim().slice(0, 500) : "";
  if (!t || !(await allowed(1))) return null;
  try {
    const res = await api.parseSearchIntent(t);
    return {
      query: res.query_untrusted,
      chips: res.chips.map((c) => ({ field: c.field, value: String(c.value), text: c.text_untrusted })),
      unmatched: res.unmatched_untrusted,
      needsPlan: res.needs_plan,
    };
  } catch {
    return null;
  }
}

/**
 * The next courses of the list on the page: `address` is its `/search?…`, `cursor` where to go on. Drawn here, so the cards
 * stay out of the client bundle. Null: over the limit, or the API failed.
 */
export async function moreCourses(address: unknown, cursor: unknown): Promise<{ cards: ReactNode; count: number; next: string | null } | null> {
  if (typeof address !== "string" || typeof cursor !== "string" || address.length > 4000 || cursor.length > 1000 || !(await allowed(3))) return null;
  const sp: Record<string, string[]> = {};
  for (const [k, v] of new URLSearchParams(address.split("?")[1] ?? "")) if (!(k in Object.prototype)) (sp[k] ??= []).push(v);
  try {
    const { state } = readKnownState({ ...sp, cursor }, await api.datasetInfo());
    const [res, i18n] = await Promise.all([state.like ? similar(state) : search(state), getI18n()]);
    const { items } = res;
    return { cards: await Cards({ items, i18n, named: true }), count: items.length, next: res.next_cursor ?? null };
  } catch {
    return null;
  }
}

/** The courses behind "Show them": the ones the list opens up (REC-08), at most 50, with what each needs. */
export async function unlockedCourses(input: unknown): Promise<ReactNode> {
  const via = new Map<string, string[]>();
  for (const c of Array.isArray(input) ? input.slice(0, 50) : []) {
    const [code] = cleanBasket([(c as { code?: unknown } | null)?.code]);
    if (code) via.set(code, cleanBasket((c as { via?: unknown }).via));
  }
  if (via.size === 0 || !(await allowed(1))) return null;
  try {
    const [res, i18n] = await Promise.all([api.searchCourses({ within_codes: [...via.keys()], limit: 50, sort: "code", include: [] } as unknown as SearchQuery), getI18n()]);
    return await UnlockedRows({ items: res.items, via, i18n });
  } catch {
    return null;
  }
}

/** One course in the search panel. `row` is drawn here, so no dictionary and no number rule is in the browser. */
export type QuickRow = { code: string; title: string; when: string; /** `when` without the level. */ short: string; row: ReactNode };
export type Quick = {
  total: number;
  rows: QuickRow[];
  /** What was read as a filter, in the student's own words. */
  chips: IntentChip[];
  /** `/search?…` with the same words and filters (no locale prefix). */
  more: string;
  /** Nothing found: words that find something on their own, or "filters" when everything was read as filters. */
  way: { word: string } | "filters" | null;
  /** The best matches, more than there are rows: the home page's compass marks them. */
  codes: string[];
};
const QUICK_ROWS = 5;
const QUICK_CODES = 10;

function quickRow(c: CourseHit, labels: PartLabels, limits: readonly MetricLimits[], minStudents: number): QuickRow {
  const title = hitTitle(c, labels.locale);
  return {
    code: c.code,
    title,
    when: whenLine(c, labels),
    short: whenLine(c, labels, false),
    row: (
      <CourseRowBody
        c={c}
        limits={limits}
        minStudents={minStudents}
        labels={labels}
        title={<span className="block text-body font-medium [overflow-wrap:anywhere] lg:truncate">{title}</span>}
      />
    ),
  };
}

/**
 * The search panel (search window, home page field; SRCH-01, SRCH-07): reads the words like the intent box, then runs the
 * same search as /search, so the number here is the number there. `off`: chips the student turned back into plain words
 * (`field:value`). Null: over the limit, or the API failed.
 */
export async function quickSearch(text: unknown, off: unknown): Promise<Quick | null> {
  const words = typeof text === "string" ? text.trim().slice(0, 500) : "";
  if (!words || !(await allowed(2))) return null;
  const find = (state: SearchState, limit: number) => api.searchCourses({ ...toQuery(state, limit), include: [] } as SearchQuery);
  try {
    const read = await api.parseSearchIntent(words).catch(() => null); // unread, the words are searched as they are
    const intent = keepChips(
      { query: read ? read.query_untrusted : words, chips: (read?.chips ?? []).map((c) => ({ field: c.field, value: String(c.value), text: c.text_untrusted })) },
      Array.isArray(off) ? off.filter((x): x is string => typeof x === "string") : [],
    );
    const { state } = applyIntent({}, [], intent);
    if (Object.keys(state).length === 0) state.q = [words];
    if (state.q) state.q = state.q.map(cutQuery); // the filters were read from all of the words
    const [res, thresholds, limits, { parts }] = await Promise.all([find(state, QUICK_CODES), getThresholds(), getLimits(), getI18n()]);
    let way: Quick["way"] = null;
    if (res.total === 0) {
      // Only words that are searched: one that was read as a filter says nothing on its own ("rated").
      const word = state.q && (await firstWord(state.q[0], intent.chips.length > 0));
      way = word ? { word } : state.q ? null : "filters";
    }
    return { total: res.total, rows: res.items.slice(0, QUICK_ROWS).map((c) => quickRow(c, parts, limits, thresholds.minShareN)), codes: res.items.map((c) => c.code), chips: intent.chips, more: searchHref(state), way };
  } catch {
    return null;
  }
}
