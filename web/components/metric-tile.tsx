import type { ReactNode } from "react";
import { SampleSize } from "@/components/sample-size";
import { EN, type I18n } from "@/lib/i18n";
import type { Thresholds } from "@/lib/thresholds";
import { cn } from "@/lib/utils";

/**
 * One headline number on a card: mono label with its sample size under it, big value, caption (UX-05: every
 * metric shows its n).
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
  sampleUnit,
  smallSample,
  missing = "none",
  detail,
  className,
  hideSample,
  i18n = EN,
  thresholds,
}: {
  label: string;
  value: ReactNode | null;
  /** Unit after the value, e.g. "%" or "/ 5". */
  unit?: string;
  sampleSize: number | null;
  /** Words after n, singular and plural. */
  sampleUnit?: { one: string; other: string };
  /** Force the small-sample marker on or off (default: n < thresholds.smallSample). */
  smallSample?: boolean;
  missing?: "none" | "hidden" | "few" | "passfail";
  /** Optional one-line context under the value, e.g. "Top 20% in department". */
  detail?: ReactNode;
  className?: string;
  /** Home: no printed n (maintainer decision 2026-12-12); screen readers still hear it. The course page keeps it. */
  hideSample?: boolean;
  i18n?: I18n;
  thresholds: Thresholds;
}) {
  const absent = value === null;
  const MISSING = i18n.t.sample.missing;
  const [one, other] = i18n.t.units.response;
  // Visual order: mono label, its n, the big value, then a caption. DOM order stays label, value, n.
  return (
    <dl className={cn("glass flex min-w-0 flex-wrap content-start items-baseline gap-x-3 gap-y-1 rounded-lg border p-4 text-card-foreground", className)}>
      <dt className="label-mono order-first max-w-full shrink-0 grow text-muted-foreground [overflow-wrap:anywhere]">{label}</dt>
      <dd className="order-1 flex min-h-11 basis-full items-baseline gap-1 text-h1 font-bold tabular-nums">
        {absent ? (
          <span className="text-h2 text-muted-foreground">{MISSING[missing][0]}</span>
        ) : (
          <>
            {value}
            {unit && <span className="text-body font-medium text-muted-foreground">{unit}</span>}
          </>
        )}
      </dd>
      {detail && !absent && <dd className="order-1 basis-full text-caption">{detail}</dd>}
      {hideSample && !absent && sampleSize === null ? null : absent || sampleSize === null ? (
        <dd className="order-1 basis-full pt-1 text-caption font-normal text-muted-foreground">
          {absent ? MISSING[missing][1].replace("{n}", String(thresholds.minShareN)) : i18n.t.sample.unknown}
        </dd>
      ) : (
        // Own row under the label, so a row of tiles lines up whatever the label and unit lengths (top-right wrapped unevenly).
        <dd className={hideSample ? "sr-only" : "order-first basis-full"}>
          <SampleSize n={sampleSize} one={sampleUnit?.one ?? one} other={sampleUnit?.other ?? other} small={smallSample} i18n={i18n} thresholds={thresholds} />
        </dd>
      )}
    </dl>
  );
}
