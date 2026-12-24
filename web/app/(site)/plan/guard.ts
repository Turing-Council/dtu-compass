// What every server action of the planner shares: the limit per client, how a failure looks, and a plan as the API takes it.
// Its own file: a "use server" file can only export actions, and each of those can be called from outside.
import { headers } from "next/headers";
import { ApiError, type Schemas } from "@/lib/api/client";
import { cleanExtras, type Plan, stripGrades } from "@/lib/plan";
import { type Bucket, clientKey, inCidrs, take } from "@/lib/rate-limit";

// SEC-03, interim: the same per-client limit and configuration as app/(search)/search/actions.tsx (see there),
// with its own buckets. A check costs 1 point; the planner checks after every change, debounced.
const PER_MINUTE = Number(process.env.DISCOVER_RATE_PER_MINUTE) || 600;
const buckets = new Map<string, Bucket>();
export async function allowed(cost: number): Promise<boolean> {
  const h = await headers();
  const key = clientKey((n) => h.get(n), process.env.TRUSTED_CLIENT_IP_HEADER, !!process.env.TRUSTED_PROXY);
  if (inCidrs(key, process.env.DISCOVER_ALLOWLIST_CIDRS)) return true;
  return take(buckets, key ?? "shared", cost, PER_MINUTE, Date.now());
}

/** Why a call gave nothing: the API is down or loading, the client is going too fast, or the input was refused. */
export type Failed = { error: "unavailable" | "limited" | "invalid"; message?: string };
const failed = (e: unknown): Failed =>
  e instanceof ApiError && (e.status === 422 || e.status === 404) ? { error: "invalid", message: e.body?.message } : { error: "unavailable" };
export async function guarded<T>(cost: number, run: () => Promise<T>): Promise<T | Failed> {
  if (!(await allowed(cost))) return { error: "limited" };
  try {
    return await run();
  } catch (e) {
    return failed(e);
  }
}

/**
 * A plan as validate_plan's `plan_json` (defaults written out: the generated types require them). Grades never
 * leave the web server either: the browser strips them before posting, and this strips them again. The one exception is
 * `planLink` when the owner puts them in the link.
 */
export function planJson(plan: Plan, grades = false): Schemas["PlanJsonIn"] {
  const p = grades ? plan : stripGrades(plan);
  return {
    ...cleanExtras(p),
    title: p.title || null,
    programme: p.programme ?? null,
    start_term: p.start_term,
    ects_target: p.ects_target,
    items: p.items.map((i) => ({ ...i, span_periods: i.span_periods ?? null, suggested: !!i.suggested })),
  };
}
