// The words Low, Normal and High (workload: Light, Normal, Heavy) for lists of courses (CRS-02). The limits are data
// from get_dataset_info's `metric_limits`, never numbers here. The rule is `level` in backend/dtuca/domain/metrics.py;
// both are tested against backend/tests/fixtures/levels.json. Pure: no framework imports.
import type { components } from "./api/schema";
import { fixed } from "./format.ts";

export type MetricLimits = components["schemas"]["MetricLimitsOut"];
export type Level = "low" | "normal" | "high" | "small_sample";

/**
 * The word for one number; null without a number, or without limits for it (show the number alone).
 * `sample`: every grade of the course for avg_grade and pass_pct (`grade_students`, `stats.grade.students`),
 * evaluation answers (`votes`) for rating and workload.
 */
export function level(limits: readonly Omit<MetricLimits, "usual">[], metric: MetricLimits["metric"], value: number | null | undefined, sample: number | null | undefined): Level | null {
  const l = limits.find((x) => x.metric === metric);
  if (value == null || !l) return null;
  if (sample == null || sample < l.min_sample) return "small_sample";
  const shown = Number(fixed(value, l.decimals)); // the number as the page shows it, then compare
  return shown <= l.low_max ? "low" : shown >= l.high_min ? "high" : "normal";
}
