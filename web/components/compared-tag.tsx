import { TriangleDownIcon, TriangleUpIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import type { PartLabels } from "@/lib/i18n";
import { level, type MetricLimits } from "@/lib/levels";

/**
 * How a number compares with other courses at DTU: Low, Normal or High, or "Small sample" when few people are behind it.
 * Nothing without limits from the server. For workload use WorkloadTag: it has other words and colours.
 */
export function ComparedTag({
  metric,
  value,
  sample,
  limits,
  labels,
  hideNormal,
  look = "filled",
  className,
}: {
  metric: "avg_grade" | "pass_pct" | "rating";
  value: number | null;
  /** Every grade of the course, or the answers behind a rating (lib/levels.ts). */
  sample: number | null;
  limits: readonly MetricLimits[];
  labels: Pick<PartLabels, "low" | "normal" | "high" | "smallSample">;
  /** In lists: only what stands out gets a word. */
  hideNormal?: boolean;
  look?: "filled" | "flat";
  className?: string;
}) {
  const l = level(limits, metric, value, sample);
  if (l === null || (l === "normal" && hideNormal)) return null;
  if (l === "low" || l === "high")
    return (
      <Badge tone={l === "low" ? "bad" : "good"} look={look} icon={l === "low" ? <TriangleDownIcon className="text-foreground" /> : <TriangleUpIcon className="text-foreground" />} className={className}>
        {labels[l]}
      </Badge>
    );
  return (
    <Badge look={look} className={className}>
      {l === "normal" ? labels.normal : labels.smallSample}
    </Badge>
  );
}
