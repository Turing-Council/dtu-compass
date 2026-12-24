// The planner's signed-in calls from the browser (/api/v1/*, the session cookie; PLAN-01), and how a failed server
// action looks. No React.
import type { Failed } from "@/app/(site)/plan/actions";
import type { Me } from "@/lib/onboarding";
import type { AccountSummary, PostTool, ToolCall } from "@/lib/plan";

/** A same-origin POST with the session cookie (CSRF: the api checks Sec-Fetch-Site / Origin). */
export const call: ToolCall = async (path, body) => {
  try {
    const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
    const retryAfter = Number(r.headers.get("retry-after")) || undefined;
    return { status: r.status, body: await r.json().catch(() => null), retryAfter };
  } catch {
    return { status: 0, body: null };
  }
};
/** get_me as the planner uses it: "Get set up"'s fields plus the plan list and the plan limit. */
export type Account = Me & { plans: AccountSummary[]; max: number };
/** The signed-in student's plans (get_me); null when signed out or the api has no web sign-in (AUTH_ENABLED off). */
export async function readMe(): Promise<Account | null> {
  const r = await call("/api/v1/get_me", {});
  return r.status === 200 && Array.isArray(r.body?.plans)
    ? { plans: r.body.plans as Account["plans"], max: Number(r.body.max_plans) || 20, agent_connected: r.body.agent_connected === true }
    : null;
}
/** The parsed answer, or null when it failed. */
export const postJson: PostTool = async (path, body) => {
  const r = await call(path, body);
  return r.status === 200 ? r.body : null;
};
/** A server action (app/(site)/plan/actions.ts) answered with a failure. */
export const isFailed = (x: unknown): x is Failed => !!x && typeof x === "object" && "error" in x;
