"use server";

// The server function behind the course page's "Report a data issue" (FDB-01). The browser can't reach the API, so this
// calls the registry tool report_data_issue from the web server (AGT-13); the API stores the report and pings the
// maintainers. Everything from the browser is untrusted and goes through cleanReport: only the course code, the kind
// and the note are sent on (FDB-04, scrubbed context: never the page URL, a plan or anything stored in the browser).
// The visitor's address reaches the API's own per-IP limit (SEC-03) through the forwarding headers (ADR-006).
import { headers } from "next/headers";
import { api, ApiError } from "@/lib/api/client";
import { type Bucket, clientKey, inCidrs, take } from "@/lib/rate-limit";
import { cleanReport } from "@/lib/report";

// A loose per-client limit in front of the API's own, same configuration as /discover and the planner (see
// app/(site)/discover/actions.tsx): DISCOVER_ALLOWLIST_CIDRS (DTU's egress ranges) skip it; REPORT_RATE_PER_MINUTE
// is the burst and the refill per minute (default 5: a report is a rare, deliberate act).
const PER_MINUTE = Number(process.env.REPORT_RATE_PER_MINUTE) || 5;
const buckets = new Map<string, Bucket>();
async function allowed(): Promise<boolean> {
  const h = await headers();
  const key = clientKey((n) => h.get(n), process.env.TRUSTED_CLIENT_IP_HEADER, !!process.env.TRUSTED_PROXY);
  if (inCidrs(key, process.env.DISCOVER_ALLOWLIST_CIDRS)) return true;
  return take(buckets, key ?? "shared", 1, PER_MINUTE, Date.now());
}

/** `limited`: too many reports (`retryAfter` seconds, when the API said); `invalid`: refused input; `unavailable`: API down. */
export type ReportResult = { ok: true } | { ok: false; error: "limited" | "invalid" | "unavailable"; retryAfter?: number };

/** FDB-01: report_data_issue for the course, with the visitor's `{ code, kind, note, hp_field }` (hp_field: the honeypot). */
export async function reportIssue(raw: unknown): Promise<ReportResult> {
  const report = cleanReport(raw);
  if (report === "bot") {
    console.warn("report: honeypot drop"); // counted, never the payload: a spike means a bot (or an autofill that needs a new field name)
    return { ok: true }; // looks like it worked; nothing is sent
  }
  if (!report) return { ok: false, error: "invalid" };
  if (!(await allowed())) return { ok: false, error: "limited" };
  try {
    await api.reportDataIssue(report);
    return { ok: true };
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) {
      const wait = Number((e.body as { retry_after_seconds?: unknown } | null)?.retry_after_seconds);
      return { ok: false, error: "limited", retryAfter: Number.isFinite(wait) && wait > 0 ? wait : undefined };
    }
    return { ok: false, error: e instanceof ApiError && (e.status === 422 || e.status === 404) ? "invalid" : "unavailable" };
  }
}
