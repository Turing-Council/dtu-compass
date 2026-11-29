import { useId } from "react";
import { cn } from "@/lib/utils";

/** The Danish 7-step scale, best to worst. 00 and -3 are failing grades. */
export const GRADE_STEPS = ["12", "10", "7", "4", "02", "00", "-3"] as const;
export type Grade = (typeof GRADE_STEPS)[number];

const PF = new Set(["pass", "fail"]);
type Bar ={ key: string; label: string; count: number; fail: boolean };

/**
 * Server-rendered grade histogram (PERF-03: plain SVG, no chart library).
 * Each bar has a visible grade label and percentage; failing grades are also hatched,
 * so colour is never the only signal (UX-01). A screen-reader table carries the counts.
 *
 * <GradeDistribution counts={{ "12": 41, "10": 77, ... }} passFail={{ passed: 3, failed: 1 }} caption="Exam, winter 2025" />
 */
export function GradeDistribution({
  counts,
  passFail,
  caption,
  className,
}: {
  counts?: Partial<Record<Grade, number>> | null;
  passFail?: { passed: number; failed: number } | null;
  /** Shown above the chart, e.g. the exam term. */
  caption?: string;
  className?: string;
}) {
  const hatch = useId();
  const bars: Bar[] = [];
  if (counts) {
    for (const g of GRADE_STEPS) bars.push({ key: g, label: g, count: counts[g] ?? 0, fail: g === "00" || g === "-3" });
  }
  if (passFail) {
    bars.push({ key: "pass", label: "Pass", count: passFail.passed, fail: false });
    bars.push({ key: "fail", label: "Fail", count: passFail.failed, fail: true });
  }
  const total = bars.reduce((s, b) => s + b.count, 0);
  const max = Math.max(1, ...bars.map((b) => b.count));
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);

  return (
    <figure className={cn("min-w-0", className)}>
      <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-caption">{caption ?? "Grade distribution"}</span>
        <span className="label-mono text-muted-foreground tabular-nums">n = {total.toLocaleString("en")}</span>
      </figcaption>
      {total === 0 ? (
        <p className="rounded-md border border-dashed px-4 py-6 text-caption text-muted-foreground">No grade data for this term.</p>
      ) : (
        <>
          <svg width="0" height="0" className="absolute" aria-hidden>
            <defs>
              <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" className="fill-chart-fail/25" />
                <rect width="3" height="6" className="fill-chart-fail" />
              </pattern>
            </defs>
          </svg>
          {/* 7-step bars, then pass/fail on its own row at the same column width */}
          {[bars.filter((b) => !PF.has(b.key)), bars.filter((b) => PF.has(b.key))].filter((g) => g.length).map((group, gi) => (
          <div
            key={gi}
            className={cn("grid gap-1 sm:gap-2", gi > 0 && "mt-5")}
            style={{ gridTemplateColumns: `repeat(${counts ? GRADE_STEPS.length : 2}, minmax(0, 1fr))` }}
            aria-hidden
          >
            {group.map((b) => (
              <div key={b.key} className="flex min-w-0 flex-col items-center gap-1">
                <span className="text-[0.6875rem] leading-4 text-muted-foreground tabular-nums sm:text-caption">{pct(b.count)}%</span>
                <svg viewBox="0 0 10 100" preserveAspectRatio="none" className="h-28 w-full sm:h-36">
                  <rect width="10" height="100" className="fill-chart-track" rx="0.6" />
                  <rect
                    y={100 - (b.count / max) * 100}
                    width="10"
                    height={(b.count / max) * 100}
                    rx="0.6"
                    className={b.fail ? "" : "fill-chart-bar"}
                    fill={b.fail ? `url(#${hatch})` : undefined}
                  />
                </svg>
                <span className="font-mono text-label font-medium">{b.label}</span>
              </div>
            ))}
          </div>
          ))}
          <table className="sr-only">
            <caption>{caption ?? "Grade distribution"}</caption>
            <thead>
              <tr>
                <th scope="col">Grade</th>
                <th scope="col">Students</th>
                <th scope="col">Share</th>
              </tr>
            </thead>
            <tbody>
              {bars.map((b) => (
                <tr key={b.key}>
                  <th scope="row">{b.label}</th>
                  <td>{b.count}</td>
                  <td>{pct(b.count)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </figure>
  );
}
