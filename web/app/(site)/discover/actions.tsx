"use server";

// Server functions for /discover. The browser can't reach the API (API_URL is server-side and the CSP allows
// only 'self'), so these call the registry tools from the web server, like every page does (AGT-13).
// POST bodies, so the basket, interests and pasted studieplan text never end up in URLs, CDN keys or logs (§5).
// Every input is untrusted.
import type { ReactElement } from "react";
import { headers } from "next/headers";
import { FilterFields } from "@/components/filters";
import { api, ApiError } from "@/lib/api/client";
import { readState } from "@/lib/search-params";
import { cleanBasket, cleanEntries } from "@/lib/discover";
import { getI18n } from "@/lib/i18n-server";
import { type Bucket, clientKey, inCidrs, take } from "@/lib/rate-limit";
import { DiscoverResults, RateLimited } from "./results";

export type Picked = { code: string; title: string | null };

// SEC-03, interim: the API sees only this server's address for these calls, so limit per client here (lib/rate-limit.ts;
// forwarding a trusted client IP to the API instead: issue #74). Configuration:
// - TRUSTED_CLIENT_IP_HEADER: production sets `cf-connecting-ip` (the origin is reachable through the tunnel only).
//   TRUSTED_PROXY=1 instead trusts the X-Forwarded-For entry our own proxy appends. With neither, every caller shares
//   one bucket (development, tests).
// - DISCOVER_ALLOWLIST_CIDRS: DTU's egress ranges skip the limit. Campus NAT puts hundreds of students behind one
//   address, so a per-IP cap there would block real use (SEC-03); the loose default below covers other shared networks.
// - DISCOVER_RATE_PER_MINUTE: points per client per minute, default 600. A recommendation costs 1, or 3 with free
//   text (it runs the embedding model); a paste import 2. Autocomplete has its own bucket at 1 point per lookup, so
//   typing never eats the budget for recommendations.
const PER_MINUTE = Number(process.env.DISCOVER_RATE_PER_MINUTE) || 600;
const buckets = { recommend: new Map<string, Bucket>(), suggest: new Map<string, Bucket>() };
async function allowed(kind: keyof typeof buckets, cost: number): Promise<boolean> {
  const h = await headers();
  const key = clientKey((n) => h.get(n), process.env.TRUSTED_CLIENT_IP_HEADER, !!process.env.TRUSTED_PROXY);
  if (inCidrs(key, process.env.DISCOVER_ALLOWLIST_CIDRS)) return true;
  return take(buckets[kind], key ?? "shared", cost, PER_MINUTE, Date.now());
}

/**
 * What the form shows after a post: the results (server-rendered markup) and, only for a post made without JS
 * (the page is rendered again from scratch), the filters and interests as they were posted, so the next post,
 * e.g. the pager, still carries them. With JS the form keeps its own fields and these stay null.
 */
export type DiscoverState = { results: ReactElement; filters: ReactElement | null; interests: string | null };

/**
 * recommend_courses for the posted form: `basket` codes, `interests`, the filters and the pager's `cursor`. The
 * form's action through useActionState, so it also works without JS. `_previous` is unused.
 */
export async function recommend(_previous: DiscoverState, form: FormData): Promise<DiscoverState> {
  const entries = [...form].filter((e): e is [string, string] => typeof e[1] === "string");
  const params = cleanEntries(entries.filter(([k]) => k !== "basket"));
  const basket = cleanBasket(entries.filter(([k]) => k === "basket").map(([, v]) => v));
  const i18n = await getI18n();
  if (!(await allowed("recommend", params.interests?.[0]?.trim() ? 3 : 1))) return { results: <RateLimited i18n={i18n} />, filters: null, interests: null };
  // A plain form post (no JS) carries the action id in the body, not this header. Its result goes straight to the
  // HTML renderer, not through the RSC payload, so it must already be rendered: no async components left in it,
  // and no client components (the results use plain links for that).
  if ((await headers()).has("next-action")) return { results: <DiscoverResults basket={basket} params={params} />, filters: null, interests: null };
  const state = {
    results: await DiscoverResults({ basket, params }),
    filters: <FilterFields info={await api.datasetInfo()} state={readState(params)} i18n={i18n} />,
    interests: params.interests?.[0] ?? "",
  };
  // React writes the current state into the re-rendered form as the next post's "previous state"; markup can't be
  // written there (the form would lose its action), and the previous state is unused anyway: write nothing.
  // Covered by e2e/discover.spec.ts "discover without JavaScript" (a second post, the pager, must still work).
  return Object.assign(state, { toJSON: () => null });
}

/** Autocomplete: search_courses in `auto` mode (code and title matching only, never the embedding model). */
export async function suggest(query: unknown): Promise<Picked[]> {
  const q = typeof query === "string" ? query.trim().slice(0, 100) : "";
  if (!q || !(await allowed("suggest", 1))) return [];
  const { locale } = await getI18n();
  try {
    const res = await api.searchCourses({ query: q, mode: "auto", limit: 8 });
    return res.items.map((c) => ({ code: c.code, title: (locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? null }));
  } catch {
    return [];
  }
}

/**
 * REC-06: the course codes in text pasted from studieplan.dtu.dk (parse_study_planner_text), checked against the
 * catalogue: `found` with titles, `unknown` for codes it doesn't have. A failure reaches the client as an error.
 */
export async function importPaste(text: unknown): Promise<{ found: Picked[]; unknown: string[]; limited?: true }> {
  if (typeof text !== "string" || !text.trim()) return { found: [], unknown: [] };
  if (!(await allowed("recommend", 2))) return { found: [], unknown: [], limited: true };
  const { locale } = await getI18n();
  const parsed = await api.parseStudyPlannerText(text.slice(0, 20000));
  const codes = cleanBasket(parsed.items.map((i) => i.code));
  if (codes.length === 0) return { found: [], unknown: [] };
  // get_courses answers 404 when none of the codes exists: then they are all unknown.
  const res = await api.getCourses({ codes, detail: "summary" }).catch((e: unknown) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  });
  const titles = new Map(res?.courses.map((c) => [c.code, (locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? null]));
  return { found: codes.filter((c) => titles.has(c)).map((code) => ({ code, title: titles.get(code) ?? null })), unknown: codes.filter((c) => !titles.has(c)) };
}
