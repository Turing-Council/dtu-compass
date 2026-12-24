import { cache } from "react";
import { api, type Course, type CourseHit, getThresholds, type Schemas } from "@/lib/api/client";
import { packCourses, type WorkloadLimits } from "@/lib/compass";
import { type GradeCounts, sumGrades } from "@/lib/grades";
import type { Thresholds } from "@/lib/thresholds";
import { thresholdsFresh } from "@/lib/thresholds";

/** Cards on the widest screen; narrower ones show the first six or four. */
const TOP = 8;
/** The needle's course while nobody touches the dial: a well-known one in the middle of the picture. The most taken course with a workload where it is missing. */
const RESTING = "34753";

export type Taken = { c: CourseHit; counts: GradeCounts | null; official: string };
export type HomeData = {
  release: number;
  total: number;
  /** The most taken courses, as the server sorts them. */
  taken: Taken[];
  thresholds: Thresholds;
  metricLimits: Schemas["MetricLimitsOut"][];
  /** Null when the server has no workloads, or no limits for them: the page then has no compass. */
  compass: { pack: string; departments: { code: string; count: number }[]; limits: WorkloadLimits; needle: Course } | null;
  /** Of every course on the compass, for the card at the pointer. */
  titles: { code: string; title_en: string | null; title_da: string | null; avg_grade: number | null }[];
};

export const countsOf = (c: Course | undefined): GradeCounts | null => sumGrades((c?.stats?.history ?? []).map((h) => h.grade_counts));

async function load(release: number): Promise<HomeData> {
  const [top, info, thresholds] = await Promise.all([api.searchCourses({ sort: "students_per_term", order: "desc", limit: TOP, include: ["facet_counts"] }), api.datasetWorkloads(), getThresholds()]);
  const workloads = info.workloads ?? [];
  const limits = info.metric_limits?.find((l) => l.metric === "workload");
  const has = new Set(workloads.map((w) => w.code));
  const resting = has.has(RESTING) ? RESTING : (top.items.find((c) => has.has(c.code))?.code ?? workloads[0]?.code);
  const codes = [...new Set([...top.items.map((c) => c.code), ...(resting ? [resting] : [])])];
  const stats = new Map(codes.length ? (await api.getCourses({ codes, detail: "stats" })).courses.map((c) => [c.code, c]) : []);
  const needle = resting ? stats.get(resting) : undefined;
  return {
    release,
    total: top.total,
    taken: top.items.map((c) => ({ c, counts: countsOf(stats.get(c.code)), official: stats.get(c.code)?.links.kurser_url ?? `https://kurser.dtu.dk/course/${c.academic_year}/${c.code}` })),
    thresholds,
    metricLimits: info.metric_limits ?? [],
    compass:
      limits && needle
        ? {
            pack: packCourses(workloads, limits),
            departments: Object.entries(top.facet_counts?.departments ?? {}).map(([code, count]) => ({ code, count })),
            limits: { low_max: limits.low_max, high_min: limits.high_min, decimals: limits.decimals, min_sample: limits.min_sample },
            needle,
          }
        : null,
    titles: workloads.map(({ code, title_en, title_da, avg_grade }) => ({ code, title_en, title_da, avg_grade })),
  };
}

let kept: { release: number; at: number; value: Promise<HomeData> } | null = null;

/**
 * Everything the home page shows, kept in this process per data release (and at most THRESHOLDS_TTL_MS), like the
 * thresholds in lib/api/client.ts: the release id comes from the get_dataset_info the footer already fetches, so a normal
 * request makes no other API call (PERF-03). The first visitors after a release share one load. When it fails the last
 * data is used; with none it throws, and the route answers 5xx (error.tsx).
 * shortcut: per process, not shared between replicas; each loads once per release.
 */
export const homeData = cache(async (): Promise<HomeData> => {
  const before = kept;
  try {
    const { release_id: release } = await api.datasetInfo();
    if (before && thresholdsFresh(before, release, Date.now())) return await before.value;
    const mine = { release, at: Date.now(), value: load(release) };
    kept = mine;
    try {
      return await mine.value;
    } catch (e) {
      if (kept === mine) kept = before;
      throw e;
    }
  } catch (e) {
    if (before) return before.value;
    throw e;
  }
});
