import type { ReactNode } from "react";
import { ComparedTag } from "@/components/compared-tag";
import { NeedleMark } from "@/components/needle-mark";
import { WorkloadTag } from "@/components/workload-tag";
import { countText, fill, fixed, percent } from "@/lib/format";
import type { GradeView } from "@/lib/grades";
import type { PartLabels } from "@/lib/i18n";
import { level, type MetricLimits } from "@/lib/levels";
import { cn } from "@/lib/utils";

type Metric = MetricLimits["metric"];

// Where a value stands on its scale, 0 to 1: grades from −3 to 12, shares from 0 to 100, answers from 1 to 5.
const SCALE: Record<Metric, (v: number) => number> = {
  avg_grade: (v) => (v + 3) / 15,
  pass_pct: (v) => v / 100,
  workload: (v) => (v - 1) / 4,
  rating: (v) => (v - 1) / 4,
};
const place = (metric: Metric, v: number) => `${Math.min(1, Math.max(0, SCALE[metric](v))) * 100}%`;
const COUNT = { avg_grade: "grades", pass_pct: "signUps", workload: "answers", rating: "answers" } as const;

/**
 * One number of a course on a small card: how it compares with other courses at DTU, a scale with the needle at what is
 * usual, and how many people are behind it (UX-05). Without a value it says why, and is only as high as its words.
 */
export function MetricTile({
  metric,
  value,
  sample,
  count = sample,
  view,
  limits,
  labels,
  info,
  note,
  className,
}: {
  metric: Metric;
  value: number | null;
  /** What decides "Small sample": every grade of the course, or the answers (lib/levels.ts). */
  sample: number | null;
  /** The number printed below, when it is not `sample`: for the average only the grades from −3 to 12. */
  count?: number | null;
  /** For the two grade numbers: `gradeView` (lib/grades.ts). */
  view?: GradeView;
  limits: readonly MetricLimits[];
  labels: PartLabels;
  /** An info button for the corner. */
  info?: ReactNode;
  /** One more line below, e.g. that older terms are counted too. */
  note?: ReactNode;
  className?: string;
}) {
  const { tag, tile } = labels;
  const grades = metric === "avg_grade" || metric === "pass_pct";
  const missing: [string, string?] | null =
    view === "hidden"
      ? [tile.hidden, tile.hiddenWhy]
      : view === "few"
        ? [tile.few, countText(sample ?? 0, labels.fewLong, tag)]
        : view === "pass_fail" && metric === "avg_grade"
          ? [tile.passFail, tile.passFailWhy]
          : value == null || view === "none"
            ? [tile.none]
            : null;
  const l = level(limits, metric, value, sample);
  const usual = limits.find((x) => x.metric === metric);
  const text = (v: number, digits = 1) => (metric === "pass_pct" ? percent(v, tag) : fixed(v, digits, tag))!;
  const good = metric === "workload" ? l === "low" : l === "high";
  const bad = metric === "workload" ? l === "high" : l === "low";
  return (
    <dl className={cn("flex min-w-0 flex-col gap-1.5 rounded-xl border bg-card p-3.5 lg:p-4", !missing && "min-h-43", className)}>
      <div className="flex min-h-5 items-center gap-1">
        <dt className="min-w-0 text-detail text-muted-foreground [overflow-wrap:anywhere]">{labels.metrics[metric]}</dt>
        {info && <dd className="flex shrink-0">{info}</dd>}
      </div>
      {missing || value == null ? (
        <>
          <dd className="font-heading text-card-title">{missing?.[0]}</dd>
          {missing?.[1] && <dd className="text-small text-muted-foreground">{missing[1]}</dd>}
        </>
      ) : (
        <>
          <dd className="flex flex-wrap items-center gap-x-1.5 gap-y-1 lg:gap-x-2">
            <span className="text-number tabular-nums">
              {text(value, usual?.decimals)}
              {!grades && <span className="text-body font-normal tracking-normal text-muted-foreground">/5</span>}
            </span>
            {l === "small_sample" ? (
              <span className="text-small font-semibold text-check-text">{labels.smallSample}</span>
            ) : metric === "workload" ? (
              l && <WorkloadTag value={value} answers={sample} limits={limits} labels={labels} />
            ) : (
              <ComparedTag metric={metric} value={value} sample={sample} limits={limits} labels={labels} />
            )}
          </dd>
          <dd aria-hidden className="relative my-1 h-5">
            <span className="absolute inset-x-0 top-[7px] h-1.5 overflow-hidden rounded-[3px] bg-chart-track">
              <span className={cn("block h-full rounded-[3px]", good ? "bg-good" : bad ? "bg-bad" : "bg-chart-normal")} style={{ width: place(metric, value) }} />
            </span>
            {usual && (
              <span className="absolute top-0 -translate-x-1/2" style={{ left: place(metric, usual.usual) }}>
                <NeedleMark />
              </span>
            )}
          </dd>
          <dd className="flex flex-col text-small text-muted-foreground tabular-nums">
            {usual && <span>{fill(labels.usual, { n: text(usual.usual, usual.decimals) })}</span>}
            {count != null && <span>{countText(count, labels[COUNT[metric]], tag)}</span>}
            {note && <span>{note}</span>}
          </dd>
        </>
      )}
    </dl>
  );
}
