"use server";

// Server functions for Explore (/search, I-4). The browser can't reach the API (API_URL is server-side and the CSP allows
// only 'self'), so these call the registry tools from the web server, like every page does (AGT-13). POST bodies, so the
// intent text, the plan and the basket never end up in URLs, CDN keys or logs (§5). Every input is untrusted.
import type { ReactElement } from "react";
import { headers } from "next/headers";
import { api, type CourseHit, getThresholds, type SearchQuery } from "@/lib/api/client";
import { cleanBasket } from "@/lib/discover";
import { applyIntent, type IntentChip, keepChips } from "@/lib/explore";
import { fixed, periodLabel, slotTimes } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { cleanPlan, stripGrades } from "@/lib/plan";
import { type Bucket, clientKey, inCidrs, take } from "@/lib/rate-limit";
import { searchHref, type SearchState, toQuery } from "@/lib/search-params";
import { PersonalRows } from "./rows";

// SEC-03, interim: the API sees only this server's address for these calls, so limit per client here (lib/rate-limit.ts;
// forwarding a trusted client IP to the API instead: issue #74). Configuration:
// - TRUSTED_CLIENT_IP_HEADER: production sets `cf-connecting-ip` (the origin is reachable through the tunnel only).
//   TRUSTED_PROXY=1 instead trusts the X-Forwarded-For entry our own proxy appends. With neither, every caller shares
//   one bucket (development, tests).
// - DISCOVER_ALLOWLIST_CIDRS: DTU's egress ranges skip the limit. Campus NAT puts hundreds of students behind one
//   address, so a per-IP cap there would block real use (SEC-03); the loose default below covers other shared networks.
// - DISCOVER_RATE_PER_MINUTE: points per client per minute, default 600. Reading the intent box costs 1; the search
//   panel 2 (read, then search); the personal rows 3 (up to three tool calls).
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
 * The rows that need this browser's data: "Fits your plan" and "In your study line" (the active local plan) and "More
 * like your basket" (the basket kept since /discover). Server-rendered, so the cards stay out of the client bundle.
 */
export async function personalRows(input: { plan: unknown; basket: unknown; not: unknown }): Promise<ReactElement | null> {
  const plan = cleanPlan(input?.plan);
  const basket = cleanBasket(input?.basket);
  if ((!plan && basket.length === 0) || !(await allowed(3))) return null;
  return PersonalRows({ plan: plan && stripGrades(plan), basket, not: cleanBasket(input?.not) });
}

/** One course in the search panel, worded here so that no dictionary and no number rule is in the browser. */
export type QuickRow = { code: string; title: string; when: string; workload: string | null; average: string | null };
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

function quickRow(c: CourseHit, { t, tag, locale }: I18n, minShareN: number): QuickRow {
  // As on the cards: no average while grades are hidden, for pass/fail courses or for very few students.
  const few = c.students_per_term != null && c.students_per_term < minShareN;
  return {
    code: c.code,
    title: (locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? c.code,
    when: [c.offered_periods.map((p) => periodLabel(p, t.periods)).join(", "), slotTimes(c.slots, t.days).join(", "), c.level.join(", ")].filter(Boolean).join(" · "),
    workload: c.workload == null ? null : t.searchPage.row.workloadShort[Math.min(4, Math.max(0, Math.round(c.workload) - 1))],
    average: c.grade_state === "hidden" || few ? null : fixed(c.avg_grade, 1, tag),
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
    const [res, thresholds, i18n] = await Promise.all([find(state, QUICK_ROWS), getThresholds(), getI18n()]);
    let word: string | null = null;
    if (res.total === 0) {
      // A word that was read as a filter says nothing on its own ("light").
      const single = [...new Set((intent.query ?? words).split(/[\s,.;:!?]+/).filter((w) => w.length > 2))].filter((w) => w !== words).slice(0, 4);
      const totals = await Promise.all(single.map((w) => find({ q: [w] }, 1).then((r) => r.total, () => 0)));
      word = single[totals.findIndex((n) => n > 0)] ?? null;
    }
    return { total: res.total, rows: res.items.map((c) => quickRow(c, i18n, thresholds.minShareN)), chips: intent.chips, more: searchHref(state), word };
  } catch {
    return null;
  }
}
