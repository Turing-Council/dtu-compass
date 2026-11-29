import { plural } from "@/lib/grades";
import { cn } from "@/lib/utils";

/** Below this many students or responses a number is marked "small sample" (UX-05). */
export const SMALL_SAMPLE = 30;

/** Text marker for small samples: navy/white text with a warning-coloured dot (never coloured text). */
export function SmallSampleMarker() {
  return (
    <span className="label-mono inline-flex items-center gap-1.5 text-foreground">
      <span aria-hidden className="size-2 rounded-full bg-warning" />
      Small sample
    </span>
  );
}

/**
 * The one style for sample sizes, always with its unit ("294 students", "1,712 graded in total",
 * "18 responses"; never a bare "n ="), in mono caps, plus the small-sample marker below
 * SMALL_SAMPLE (override with `small`). `one`/`other` are the singular and plural unit words.
 */
export function SampleSize({
  n,
  one = "response",
  other = "responses",
  small,
  className,
}: {
  n: number;
  one?: string;
  other?: string;
  small?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-3 gap-y-1", className)}>
      <span className="label-mono text-muted-foreground tabular-nums">{plural(n, one, other)}</span>
      {(small ?? n < SMALL_SAMPLE) && <SmallSampleMarker />}
    </span>
  );
}
