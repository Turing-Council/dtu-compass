"use server";

// Server functions for the local planner (PLAN-01…07, ACC-01). The browser can't reach the API (API_URL is
// server-side and the CSP allows only 'self'), so these call the registry tools from the web server (AGT-13), as
// /discover does. Plans live in the browser; they are only posted here to be checked, linked or ranked against,
// and nothing is stored or logged. Every input is untrusted: plans go through cleanPlan again.
import { api, ApiError } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { cleanPlan, type FixOp, forLink, type LinkChoices, type Plan } from "@/lib/plan";
import type { Requirements } from "@/lib/programme";
import { allowed, type Failed, guarded, planJson } from "./guard";

export type { Failed };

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
/** `requirements`: the progress in `programme`, the one of the checked plan; null when we have no rules for it. */
/** Browsers keep one per plan: a change of its shape needs a new KEPT_VERSION (lib/plan-checks.ts), or an old one is drawn. */
export type Checked = { issues: Issue[]; ects: { term: string; ects: number }[]; truncated: boolean; programme: string | null; requirements: Requirements | null };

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
      programme: plan.programme ?? null,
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
  /** Courses you get no extra ECTS for beside this one; absent in older caches and in suggestions. */
  point_lock_codes?: string[];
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
      point_lock_codes: c.point_lock_codes,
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

/** REC-06 for plans: a studieplan.dtu.dk paste as plan items with their terms and statuses, and the lines that could not be read (parse_study_planner_text). */
export async function parsePaste(text: unknown): Promise<{ items: { code: string; term: string | null; status: Plan["items"][number]["status"]; grade: number | null }[]; unread_untrusted: string[] } | Failed> {
  if (typeof text !== "string" || !text.trim()) return { items: [], unread_untrusted: [] };
  return guarded(2, async () => {
    const res = await api.parseStudyPlannerText(text.slice(0, 20000));
    return { items: res.items.map((i) => ({ code: i.code, term: i.term, status: i.status ?? "planned", grade: i.grade })), unread_untrusted: res.unrecognised_lines_untrusted };
  });
}
