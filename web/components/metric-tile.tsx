import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Below this many responses a metric is marked "small sample" (UX-05). */
export const SMALL_SAMPLE = 30;

/**
 * One headline number with its mono label and sample size (UX-05: every metric shows its n).
 * `value={null}` renders "No data". `smallSample` defaults to `sampleSize < SMALL_SAMPLE`.
 *
 * <MetricTile label="Pass rate" value="91" unit="%" sampleSize={412} sampleLabel="graded" />
 */
export function MetricTile({
  label,
  value,
  unit,
  sampleSize,
  sampleLabel = "responses",
  smallSample,
  detail,
  className,
}: {
  label: string;
  value: ReactNode | null;
  unit?: string;
  sampleSize: number | null;
  sampleLabel?: string;
  smallSample?: boolean;
  /** Optional one-line context under the value, e.g. "Top 20% in department". */
  detail?: ReactNode;
  className?: string;
}) {
  const small = smallSample ?? (sampleSize !== null && sampleSize < SMALL_SAMPLE);
  return (
    <dl className={cn("flex min-w-0 flex-col gap-1 rounded-lg border bg-card p-4 text-card-foreground", className)}>
      <dt className="label-mono text-muted-foreground">{label}</dt>
      <dd className="flex items-baseline gap-1 text-h2 font-semibold tabular-nums">
        {value === null ? (
          <span className="text-body font-medium text-muted-foreground">No data</span>
        ) : (
          <>
            {value}
            {unit && <span className="text-body font-medium text-muted-foreground">{unit}</span>}
          </>
        )}
      </dd>
      {detail && <dd className="text-caption">{detail}</dd>}
      <dd className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-caption font-normal text-muted-foreground">
        <span className="tabular-nums">
          {sampleSize === null ? "Sample size unknown" : `n = ${sampleSize.toLocaleString("en")} ${sampleLabel}`}
        </span>
        {small && (
          <span className="label-mono rounded-sm border border-current px-1.5 text-warning">Small sample</span>
        )}
      </dd>
    </dl>
  );
}
