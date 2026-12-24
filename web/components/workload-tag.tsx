import { Bars1, Bars2, Bars3 } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { fixed } from "@/lib/format";
import type { PartLabels } from "@/lib/i18n";
import { level, type MetricLimits } from "@/lib/levels";

type Labels = Pick<PartLabels, "light" | "normal" | "heavy" | "lightLong" | "normalLong" | "heavyLong" | "smallSample" | "metrics" | "tag">;

/**
 * How much work a course is, in a word with bars: Light, Normal or Heavy ("Heavy workload" with `long`). A few answers
 * say "Small sample" instead. Without limits from the server there is no word, only the number.
 */
export function WorkloadTag({
  value,
  answers,
  limits,
  labels,
  long,
  look = "filled",
  className,
}: {
  /** Average answer from 1 to 5. */
  value: number | null;
  answers: number | null;
  limits: readonly MetricLimits[];
  labels: Labels;
  long?: boolean;
  look?: "filled" | "flat";
  className?: string;
}) {
  if (value == null) return null;
  const l = level(limits, "workload", value, answers);
  if (l === null) return <span className={className}>{`${long ? `${labels.metrics.workload} ` : ""}${fixed(value, 1, labels.tag)}`}</span>;
  if (l === "small_sample")
    return (
      <Badge look={look} className={className}>
        {labels.smallSample}
      </Badge>
    );
  const [tone, Bars, short, full] = {
    low: ["good", Bars1, labels.light, labels.lightLong] as const,
    normal: ["neutral", Bars2, labels.normal, labels.normalLong] as const,
    high: ["bad", Bars3, labels.heavy, labels.heavyLong] as const,
  }[l];
  return (
    <Badge tone={tone} look={look} icon={<Bars className="text-foreground" />} className={className}>
      {long ? full : short}
    </Badge>
  );
}
