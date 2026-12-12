"use server";

// Server functions for Explore (/search, I-4). The browser can't reach the API (API_URL is server-side and the CSP allows
// only 'self'), so these call the registry tools from the web server, like every page does (AGT-13). POST bodies, so the
// intent text, the plan and the basket never end up in URLs, CDN keys or logs (§5). Every input is untrusted.
import type { ReactElement } from "react";
import { headers } from "next/headers";
import { api } from "@/lib/api/client";
import { cleanBasket } from "@/lib/discover";
import type { IntentChip } from "@/lib/explore";
import { cleanPlan, stripGrades } from "@/lib/plan";
import { type Bucket, clientKey, inCidrs, take } from "@/lib/rate-limit";
import { PersonalRows } from "./rows";

// SEC-03, interim: the API sees only this server's address for these calls, so limit per client here (lib/rate-limit.ts;
// forwarding a trusted client IP to the API instead: issue #74). Configuration:
// - TRUSTED_CLIENT_IP_HEADER: production sets `cf-connecting-ip` (the origin is reachable through the tunnel only).
//   TRUSTED_PROXY=1 instead trusts the X-Forwarded-For entry our own proxy appends. With neither, every caller shares
//   one bucket (development, tests).
// - DISCOVER_ALLOWLIST_CIDRS: DTU's egress ranges skip the limit. Campus NAT puts hundreds of students behind one
//   address, so a per-IP cap there would block real use (SEC-03); the loose default below covers other shared networks.
// - DISCOVER_RATE_PER_MINUTE: points per client per minute, default 600. Reading the intent box costs 1; the personal
//   rows 3 (up to three tool calls).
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
