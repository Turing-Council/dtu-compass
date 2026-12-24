"use server";

// What "Add courses" lists (PLAN-02, PLAN-07, SRCH-01): searched, saved and suggested courses with what they build on. The
// numbers of a row are drawn here, so no dictionary and no number rule is in the browser. Same limits as ./actions.ts.
import type { ReactNode } from "react";
import { PickNumbers } from "@/components/plan/pick-numbers";
import { hitTitle } from "@/components/course-card";
import { api, type CourseHit, getLimits, getThresholds } from "@/lib/api/client";
import { whenParts } from "@/lib/format";
import { getI18n } from "@/lib/i18n-server";
import { cleanPlan, type Plan, TERM } from "@/lib/plan";
import { type Pick, withPicked } from "@/lib/plan-add";
import { type Failed, guarded, planJson } from "./guard";

/** A row of "Add courses". `when`: "Wed 8–17"; `numbers`: average grade and workload. */
export type FoundCourse = Pick & { when: string; numbers: ReactNode };
export type Found = { rows: FoundCourse[]; total: number };

const ROWS = 20;
const codesIn = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter((c): c is string => typeof c === "string" && /^[A-Z0-9]{1,10}$/.test(c)))].slice(0, 100);

/** By code: one group of courses each builds on when none of them is in the plan before `term` (validate_plan). */
async function missingFor(plan: Plan, items: CourseHit[], term: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const picks = items.map((c) => ({ code: c.code }) as Pick);
  // In tens: many courses at once clash with each other, and the check stops listing after 200 findings.
  const parts = Array.from({ length: Math.ceil(picks.length / 10) }, (_, n) => picks.slice(n * 10, n * 10 + 10));
  const answers = await Promise.all(parts.map((p) => api.validatePlan({ plan_json: planJson(withPicked(plan, p, term)) }).catch(() => null))); // without it a row only says less
  for (const a of answers)
    for (const i of a?.issues ?? []) {
      const code = i.item_id?.startsWith("pick-") ? i.item_id.slice(5) : null;
      if (code && i.code.endsWith("_prereq_missing") && !out.has(code)) out.set(code, i.missing_any_of);
    }
  return out;
}

/** How long each course is, which a search does not say: a 26-week one stands in two semesters (PLAN-12). */
async function lengthsOf(items: CourseHit[]): Promise<Map<string, { weeks: number | null; span: number | null }>> {
  if (!items.length) return new Map();
  const res = await api.getCourses({ codes: items.map((c) => c.code), detail: "summary" }).catch(() => null);
  return new Map((res?.courses ?? []).map((c) => [c.code, { weeks: c.duration_weeks, span: c.span_periods }]));
}

async function rowsOf(plan: Plan, items: CourseHit[], term: string): Promise<FoundCourse[]> {
  const [missing, lengths, limits, thresholds, { parts, locale }] = await Promise.all([missingFor(plan, items, term), lengthsOf(items), getLimits(), getThresholds(), getI18n()]);
  return items.map((c) => {
    const { periods, time } = whenParts(c, parts);
    return {
      code: c.code,
      title: hitTitle(c, locale),
      ects: c.ects,
      slots: c.slots,
      schedule_groups: c.schedule_groups,
      periods: c.offered_periods,
      weeks: lengths.get(c.code)?.weeks ?? null,
      span: lengths.get(c.code)?.span ?? null,
      missing: missing.get(c.code),
      when: time ?? periods,
      numbers: <PickNumbers c={c} limits={limits} minStudents={thresholds.minShareN} labels={parts} />,
    };
  });
}

/** Search (search_courses): `within` keeps one part of the degree, `fits` only what fits the plan's week in `term`. */
export async function searchToAdd(raw: unknown, term: unknown, ask: { q?: unknown; within?: unknown; fits?: unknown }): Promise<Found | Failed> {
  const plan = cleanPlan(raw);
  if (!plan || typeof term !== "string" || !TERM.test(term)) return { error: "invalid" };
  const query = typeof ask?.q === "string" ? ask.q.trim().slice(0, 200) : "";
  const within = codesIn(ask?.within);
  const open = !query && !within.length; // nothing asked yet: well-rated courses of this period, so the list is not empty
  return guarded(3, async () => {
    const res = await api.searchCoursesPost({
      query: query || null,
      mode: "auto",
      ...(open ? { sort: "rating", order: "desc" } : { sort: "relevance" }),
      limit: ROWS,
      include: [],
      plan_json: planJson(plan),
      filter: { within_codes: within, include_discontinued: false, prereqs_met: false, ...(ask?.fits === true ? { fits_terms: [term] } : open ? { periods: [term.slice(5)] } : {}), ...(open ? { min_votes: 20 } : {}) },
    });
    return { rows: await rowsOf(plan, res.items, term), total: res.total };
  });
}

/** The saved courses, in the order they were saved. A course that is no longer given is left out. */
export async function savedToAdd(raw: unknown, term: unknown, saved: unknown): Promise<Found | Failed> {
  const plan = cleanPlan(raw);
  if (!plan || typeof term !== "string" || !TERM.test(term)) return { error: "invalid" };
  const codes = codesIn(saved);
  if (!codes.length) return { rows: [], total: 0 };
  return guarded(3, async () => {
    const res = await api.searchCoursesPost({ mode: "auto", sort: "code", limit: 50, include: [], filter: { within_codes: codes, include_discontinued: false, prereqs_met: false } });
    const items = [...res.items].sort((a, b) => codes.indexOf(a.code) - codes.indexOf(b.code));
    return { rows: await rowsOf(plan, items, term), total: res.total };
  });
}

/** PLAN-07: what fits this semester and is close to the plan's own courses (recommend_courses). Empty for an empty plan. */
export async function suggestedToAdd(raw: unknown, term: unknown): Promise<Found | Failed> {
  const plan = cleanPlan(raw);
  if (!plan || typeof term !== "string" || !TERM.test(term)) return { error: "invalid" };
  const basket = [...new Set(plan.items.filter((i) => i.status !== "failed").map((i) => i.code))].slice(0, 20);
  if (!basket.length) return { rows: [], total: 0 };
  return guarded(3, async () => {
    const res = await api.recommendCourses({ basket_codes: basket, limit: ROWS, plan_json: planJson(plan), filter: { fits_terms: [term], prereqs_met: true, include_discontinued: false } });
    return { rows: await rowsOf(plan, res.items, term), total: res.total };
  });
}

/** PLAN-08: one semester as a calendar file (export_plan). `events` 0: nothing in it has a time, or DTU has no dates yet. `untimed`: the courses left out because they have no time. */
export async function calendarFile(raw: unknown): Promise<{ ics: string; events: number; noDates: boolean; untimed: string[] } | Failed> {
  const plan = cleanPlan(raw);
  if (!plan) return { error: "invalid" };
  return guarded(2, async () => {
    const out = await api.exportPlan({ plan_json: planJson(plan), format: "ics" });
    return { ics: out.ics, events: out.event_count, noDates: out.skipped_terms.some((t) => t.reason === "unknown_term_dates"), untimed: [...new Set(out.skipped_terms.filter((t) => t.reason === "schedule_unknown").map((t) => t.code))] };
  });
}
