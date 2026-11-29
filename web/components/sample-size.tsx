import { EN, type I18n } from "@/lib/i18n";
import { FALLBACK_THRESHOLDS, type Thresholds } from "@/lib/thresholds";
import { plural } from "@/lib/grades";
import { cn } from "@/lib/utils";

/** Text marker for small samples: navy/white text with a warning-coloured dot (never coloured text). */
export function SmallSampleMarker({ i18n = EN }: { i18n?: I18n }) {
  return (
    <span className="label-mono inline-flex items-center gap-1.5 text-foreground">
      <span aria-hidden className="size-2 rounded-full bg-warning" />
      {i18n.t.sample.small}
    </span>
  );
}

/**
 * The one style for sample sizes, always with its unit ("294 students", "1,712 graded in total",
 * "18 responses"; never a bare "n ="), in mono caps, plus the small-sample marker below
 * `thresholds.smallSample` (override with `small`). `one`/`other` are the singular and plural unit words.
 */
export function SampleSize({
  n,
  one = "response",
  other = "responses",
  small,
  className,
  i18n = EN,
  thresholds = FALLBACK_THRESHOLDS,
}: {
  n: number;
  one?: string;
  other?: string;
  small?: boolean;
  className?: string;
  i18n?: I18n;
  /** From get_dataset_info (lib/thresholds.ts); the built-in values when omitted. */
  thresholds?: Thresholds;
}) {
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-3 gap-y-1", className)}>
      <span className="label-mono text-muted-foreground tabular-nums">{plural(n, one, other, i18n.tag)}</span>
      {(small ?? n < thresholds.smallSample) && <SmallSampleMarker i18n={i18n} />}
    </span>
  );
}
