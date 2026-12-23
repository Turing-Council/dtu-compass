"use server";

// Server functions for the local planner (PLAN-01…07, ACC-01). The browser can't reach the API (API_URL is
// server-side and the CSP allows only 'self'), so these call the registry tools from the web server (AGT-13), as
// /discover does. Plans live in the browser; they are only posted here to be checked, linked or ranked against,
// and nothing is stored or logged. Every input is untrusted: plans go through cleanPlan again.
import { headers } from "next/headers";
import { api, ApiError, type Schemas } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { cleanExtras, cleanPlan, type FixOp, forLink, type LinkChoices, type Plan, stripGrades, TERM } from "@/lib/plan";
import type { Requirements } from "@/lib/programme";
import { type Bucket, clientKey, inCidrs, take } from "@/lib/rate-limit";

// SEC-03, interim: the same per-client limit and configuration as app/(search)/search/actions.tsx (see there),
// with its own buckets. A check costs 1 point; the planner checks after every change, debounced.
const PER_MINUTE = Number(process.env.DISCOVER_RATE_PER_MINUTE) || 600;
const buckets = new Map<string, Bucket>();
async function allowed(cost: number): Promise<boolean> {
  const h = await headers();
  const key = clientKey((n) => h.get(n), process.env.TRUSTED_CLIENT_IP_HEADER, !!process.env.TRUSTED_PROXY);
  if (inCidrs(key, process.env.DISCOVER_ALLOWLIST_CIDRS)) return true;
  return take(buckets, key ?? "shared", cost, PER_MINUTE, Date.now());
}

/** Why a call gave nothing: the API is down or loading, the client is going too fast, or the input was refused. */
export type Failed = { error: "unavailable" | "limited" | "invalid"; message?: string };
const failed = (e: unknown): Failed =>
  e instanceof ApiError && (e.status === 422 || e.status === 404) ? { error: "invalid", message: e.body?.message } : { error: "unavailable" };
async function guarded<T>(cost: number, run: () => Promise<T>): Promise<T | Failed> {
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
function planJson(plan: Plan, grades = false): Schemas["PlanJsonIn"] {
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

/** An issue as the planner words it: the check's structured facts (validate_plan), never its English `message`. */
export type Issue = {
  code: string;
  severity: "error" | "warning" | "info";
  item_id: string | null;
  related: string[];
  /** The courses involved: the item's first, then the related items'. */
  codes: string[];
  term: string | null;
  /** A missing prerequisite's OR-group: any one of these before the course would do. */
  missing_any_of: string[];
  slot: string | null;
  exam_slot: string | null;
  offered_periods: string[];
  ects: number | null;
  target: number | null;
  fix_ops: FixOp[];
};
/** `requirements`: progress in the plan's MSc programme (PLAN-13), null when the programme or intake has no rules. */
export type Checked = { issues: Issue[]; ects: { term: string; ects: number }[]; truncated: boolean; requirements: Requirements | null };

/** PLAN-05: every check on the plan as it is now (validate_plan). Grades are never sent. */
export async function checkPlan(raw: unknown): Promise<Checked | Failed> {
  const plan = cleanPlan(raw);
  if (!plan) return { error: "invalid" };
  return guarded(1, async () => {
    const out = await api.validatePlan({ plan_json: planJson(plan) });
    return {
      issues: out.issues.map((i) => ({
        code: i.code,
        severity: i.severity,
        item_id: i.item_id,
        related: i.related_item_ids,
        codes: i.codes,
        term: i.term,
        missing_any_of: i.missing_any_of,
        slot: i.slot,
        exam_slot: i.exam_slot,
        offered_periods: i.offered_periods,
        ects: i.ects,
        target: i.target,
        fix_ops: i.fix_ops,
      })),
      ects: out.ects_by_term.map((t) => ({ term: t.term, ects: t.ects })),
      truncated: out.issues_truncated,
      requirements: out.requirements ?? null,
    };
  });
}

/** What the planner draws for a course. */
export type CourseInfo = {
  code: string;
  title: string | null;
  ects: number | null;
  slots: string[];
  /** Alternative schedules (attend one group); absent in older caches: `slots` is then the one schedule. */
  schedule_groups?: string[][];
  periods: string[];
  weeks: number | null;
  span: number | null;
  /** Suggestions only: the student rating and its number of responses (UX-05). */
  rating?: number | null;
  votes?: number | null;
};

/** Titles, ECTS, slots and periods for the plan's courses (get_courses, summary). Unknown codes are left out. */
export async function courseInfo(codes: unknown): Promise<CourseInfo[] | Failed> {
  const list = [...new Set((Array.isArray(codes) ? codes : []).filter((c): c is string => typeof c === "string" && /^[A-Z0-9]{1,10}$/.test(c)))].slice(0, 100);
  if (!list.length) return [];
  const { locale } = await getI18n();
  return guarded(1, async () => {
    const res = await api.getCourses({ codes: list, detail: "summary" }).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404 && e.body?.code === "course_not_found") return { courses: [] };
      throw e;
    });
    return res.courses.map((c) => ({
      code: c.code,
      title: (locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? null,
      ects: c.ects,
      slots: c.slots,
      schedule_groups: c.schedule_groups,
      periods: c.offered_periods,
      weeks: c.duration_weeks,
      span: c.span_periods,
    }));
  });
}

/** Autocomplete for "Add course": search_courses in `auto` mode (never the embedding model). */
export async function findCourses(query: unknown): Promise<CourseInfo[]> {
  const q = typeof query === "string" ? query.trim().slice(0, 100) : "";
  if (!q || !(await allowed(1))) return [];
  const { locale } = await getI18n();
  try {
    const res = await api.searchCourses({ query: q, mode: "auto", limit: 8 });
    return res.items.map((c) => ({
      code: c.code,
      title: (locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? null,
      ects: c.ects,
      slots: c.slots,
      schedule_groups: c.schedule_groups,
      periods: c.offered_periods,
      weeks: null,
      span: null,
    }));
  } catch {
    return [];
  }
}

/**
 * PLAN-01, SHR-01: the plan as a link (make_plan_link). Every course is `planned` in it unless the owner chose to put
 * the status, or the grades (and the status with them), in this link.
 */
export async function planLink(raw: unknown, choices?: LinkChoices): Promise<{ fragment: string } | Failed> {
  const plan = cleanPlan(raw);
  if (!plan) return { error: "invalid" };
  const grades = choices?.grades === true;
  const status = grades || choices?.status === true;
  return guarded(1, async () => {
    const { url } = await api.makePlanLink({ plan_json: planJson(forLink(plan, { status, grades }), grades), include_status: status, include_grades: grades });
    // The page builds the URL on its own origin and language; only the `v1.…` payload is taken from the tool.
    return { fragment: url.split("#").at(-1) ?? "" };
  });
}

export type Template = { id: string; title: string; programme: string | null; start: string | null; items: number; ects: number; suggested: number };

/** Starter templates (list_templates). */
export async function templates(): Promise<Template[] | Failed> {
  return guarded(1, async () => {
    const res = await api.listTemplates({ kind: "starter" });
    return res.templates.map((t) => ({
      id: t.template_id,
      title: t.title_untrusted,
      programme: t.programme_name ?? t.programme,
      start: t.start_term,
      items: t.item_count,
      ects: t.ects_total,
      suggested: t.suggested_count,
    }));
  });
}

/** A template moved to the student's start (get_shared_plan): the plan plus the realignment warnings. */
export async function templatePlan(id: unknown, start: unknown): Promise<{ plan: Plan; title: string; warnings: string[]; itemWarnings: string[] } | Failed> {
  if (typeof id !== "string" || id.length > 100 || typeof start !== "string" || !TERM.test(start)) return { error: "invalid" };
  return guarded(1, async () => {
    const res = await api.getSharedPlan({ template_id: id, start_term: start });
    const plan = cleanPlan({ ...res.plan_json, title: res.title_untrusted, start_term: res.start_term ?? start });
    if (!plan) throw new ApiError(422, null);
    const itemWarnings = res.items.flatMap((i) => i.warnings.map((w) => `${i.code}: ${w.message}`));
    return { plan, title: res.title_untrusted, warnings: res.warnings, itemWarnings };
  });
}

/** REC-06 for plans: a studieplan.dtu.dk paste as plan items with their terms and statuses (parse_study_planner_text). */
export async function parsePaste(text: unknown): Promise<{ items: { code: string; term: string | null; status: Plan["items"][number]["status"]; grade: number | null }[]; skipped: number } | Failed> {
  if (typeof text !== "string" || !text.trim()) return { items: [], skipped: 0 };
  return guarded(2, async () => {
    const res = await api.parseStudyPlannerText(text.slice(0, 20000));
    return { items: res.items.map((i) => ({ code: i.code, term: i.term, status: i.status ?? "planned", grade: i.grade })), skipped: res.unrecognised_lines_untrusted.length };
  });
}

/**
 * PLAN-07 "Fill this term": recommend_courses with the plan's courses as the basket and the plan itself as the filter's
 * context: only courses that fit the term (offered then, no clash with the plan's weekly slots, 3-week periods
 * included) and whose mandatory prerequisites the plan covers by then (`fits_terms`, `prereqs_met`).
 */
export async function fillTerm(raw: unknown, term: unknown): Promise<CourseInfo[] | Failed> {
  const plan = cleanPlan(raw);
  if (!plan || typeof term !== "string" || !TERM.test(term)) return { error: "invalid" };
  const codes = [...new Set(plan.items.filter((i) => i.status !== "failed").map((i) => i.code))].slice(0, 50);
  if (!codes.length) return [];
  const { locale } = await getI18n();
  return guarded(2, async () => {
    const res = await api.recommendCourses({
      basket_codes: codes,
      limit: 16, // the browser leaves out courses that would push the semester far over target
      plan_json: planJson(plan),
      filter: { fits_terms: [term], prereqs_met: true, include_discontinued: false },
    });
    return res.items.map((c) => ({
      code: c.code,
      title: (locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? null,
      ects: c.ects,
      slots: c.slots,
      schedule_groups: c.schedule_groups,
      periods: c.offered_periods,
      weeks: null,
      span: null,
      rating: c.rating,
      votes: c.votes,
    }));
  });
}
