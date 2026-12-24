"use server";

// Server functions for Explore (/search, I-4). The browser can't reach the API (API_URL is server-side and the CSP allows
// only 'self'), so these call the registry tools from the web server, like every page does (AGT-13). POST bodies, so the
// intent text, the plan and the basket never end up in URLs, CDN keys or logs (§5). Every input is untrusted.
import type { ReactNode } from "react";
import { headers } from "next/headers";
import { hitTitle, whenLine } from "@/components/course-card";
import { CourseRowBody } from "@/components/course-row";
import { api, type CourseHit, getLimits, getThresholds, type SearchQuery } from "@/lib/api/client";
import { cleanBasket } from "@/lib/discover";
import { applyIntent, type IntentChip, keepChips } from "@/lib/explore";
import type { PartLabels } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import type { MetricLimits } from "@/lib/levels";
import { type Bucket, clientKey, inCidrs, take } from "@/lib/rate-limit";
import { readKnownState, searchHref, type SearchState, toQuery } from "@/lib/search-params";
import { Cards, UnlockedRows } from "./cards";
import { firstWord, search, similar } from "./data";

// SEC-03, interim: the API sees only this server's address for these calls, so limit per client here (lib/rate-limit.ts;
// forwarding a trusted client IP to the API instead: issue #74). Configuration:
// - TRUSTED_CLIENT_IP_HEADER: production sets `cf-connecting-ip` (the origin is reachable through the tunnel only).
//   TRUSTED_PROXY=1 instead trusts the X-Forwarded-For entry our own proxy appends. With neither, every caller shares
//   one bucket (development, tests).
// - DISCOVER_ALLOWLIST_CIDRS: DTU's egress ranges skip the limit. Campus NAT puts hundreds of students behind one
//   address, so a per-IP cap there would block real use (SEC-03); the loose default below covers other shared networks.
// - DISCOVER_RATE_PER_MINUTE: points per client per minute, default 600. Reading the intent box costs 1; the search
//   panel 2 (read, then search); the next courses of a list 3 (up to three tool calls); "Show them" 1.
const PER_MINUTE = Number(process.env.DISCOVER_RATE_PER_MINUTE) || 600;
const bucket = new Map<string, Bucket>();
async function allowed(cost: number): Promise<boolean> {
  const h = await headers();
  const key = clientKey((n) => h.get(n), process.env.TRUSTED_CLIENT_IP_HEADER, !!process.env.TRUSTED_PROXY);
  if (inCidrs(key, process.env.DISCOVER_ALLOWLIST_CIDRS)) return true;
  return take(bucket, key ?? "shared", cost, PER_MINUTE, Date.now());
}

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
  /** Nothing found: the first word that finds something on its own. */
  word: string | null;
};
const QUICK_ROWS = 5;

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
    const [res, thresholds, limits, { parts }] = await Promise.all([find(state, QUICK_ROWS), getThresholds(), getLimits(), getI18n()]);
    let word: string | null = null;
    if (res.total === 0) {
      // A word that was read as a filter says nothing on its own ("light").
      word = await firstWord(intent.query ?? words);
    }
    return { total: res.total, rows: res.items.map((c) => quickRow(c, parts, limits, thresholds.minShareN)), chips: intent.chips, more: searchHref(state), word };
  } catch {
    return null;
  }
}
