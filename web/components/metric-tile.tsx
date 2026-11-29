import type { ReactNode } from "react";
import { SampleSize } from "@/components/sample-size";
import { cn } from "@/lib/utils";

export { SMALL_SAMPLE } from "@/components/sample-size";

const MISSING = {
  none: ["No data", "Not available for this course"],
  hidden: ["Hidden", "Not shown for 3 or fewer students"],
  few: ["Too few", "Fewer than 5 students: no percentage"],
  passfail: ["Pass/fail", "Graded pass/fail, so there is no average"],
} as const;

/**
 * One headline number with its mono label and sample size (UX-05: every metric shows its n).
 * `value={null}` renders a missing state that keeps the tile's height: `missing="none"` (default)
 * or `"hidden"` (results withheld for 3 or fewer students, CAT-11).
 *
 * <MetricTile label="Pass rate" value="91" unit="%" sampleSize={412} sampleUnit={{ one: "graded", other: "graded" }} />
 */
export function MetricTile({
  label,
  value,
  unit,
  sampleSize,
  sampleUnit = { one: "response", other: "responses" },
  smallSample,
  missing = "none",
  detail,
  className,
}: {
  label: string;
  value: ReactNode | null;
  /** Unit after the value, e.g. "%" or "/ 5". */
  unit?: string;
  sampleSize: number | null;
  /** Words after n, singular and plural. */
  sampleUnit?: { one: string; other: string };
  /** Force the small-sample marker on or off (default: n < SMALL_SAMPLE). */
  smallSample?: boolean;
  missing?: keyof typeof MISSING;
  /** Optional one-line context under the value, e.g. "Top 20% in department". */
  detail?: ReactNode;
  className?: string;
}) {
  const absent = value === null;
  return (
    <dl className={cn("flex min-w-0 flex-col gap-1 rounded-lg border bg-card p-4 text-card-foreground", className)}>
      <dt className="label-mono text-muted-foreground">{label}</dt>
      <dd className="flex items-baseline gap-1 text-h2 font-semibold tabular-nums">
        {absent ? (
          <span className="text-muted-foreground">{MISSING[missing][0]}</span>
        ) : (
          <>
            {value}
            {unit && <span className="text-body font-medium text-muted-foreground">{unit}</span>}
          </>
        )}
      </dd>
      {detail && !absent && <dd className="text-caption">{detail}</dd>}
      <dd className="mt-auto pt-1 text-caption font-normal text-muted-foreground">
        {absent ? (
          MISSING[missing][1]
        ) : sampleSize === null ? (
          "Sample size unknown"
        ) : (
          <SampleSize n={sampleSize} one={sampleUnit.one} other={sampleUnit.other} small={smallSample} />
        )}
      </dd>
    </dl>
  );
}
