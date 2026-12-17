import { type ReactNode, useId } from "react";
import { RevealOnce } from "@/components/reveal-once";
import { SampleSize } from "@/components/sample-size";
import { EN, type I18n } from "@/lib/i18n";
import type { Thresholds } from "@/lib/thresholds";
import { GRADE_STEPS, type Grade, percentShares, shareLabel } from "@/lib/grades";
import { cn } from "@/lib/utils";

export { GRADE_STEPS, type Grade } from "@/lib/grades";

type Bar = { label: string; count: number; fail: boolean; pass?: boolean };
type Group = { name: string; bars: Bar[] };

const MIN_BAR = 3; // % of the plot height for any non-zero bar
const MIN_FAIL_BAR = 9; // tall enough for the hatch to show

/**
 * Server-rendered grade histogram (PERF-03: plain SVG, no chart library).
 *
 * The 7-step scale and pass/fail are separate groups, each with its own n and its own percentages
 * (whole numbers summing to 100). Each bar shows its share and count; failing grades are hatched, a pass/fail "pass" is dotted and
 * a legend says so, so colour is never the only signal (UX-01). Groups below `thresholds.smallSample` are marked, and below `thresholds.minShareN` bars show counts only.
 * States: `hidden` (results withheld for 3 or fewer students, CAT-11), no data (nothing passed or all
 * zero), pass/fail only. Bar heights are relative to the most common grade in the group.
 *
 * `previous` draws an earlier term's 7-step shares as faint dashed outlines behind the bars (named in the legend); both
 * terms then share one scale, the larger of their most common shares.
 *
 * <GradeDistribution grades={{ "12": 41, "10": 77, ... }} caption="Winter exam 2025" previous={{ label: "Spring 2025", grades: {...} }} />
 * <GradeDistribution passFail={{ passed: 12, failed: 3 }} />
 * <GradeDistribution hidden />
 */
export function GradeDistribution({
  grades,
  passFail,
  hidden = false,
  caption,
  previous,
  className,
  i18n = EN,
  thresholds,
  revealKey,
}: {
  grades?: Partial<Record<Grade, number>> | null;
  passFail?: { passed: number; failed: number } | null;
  hidden?: boolean;
  /** Shown above the chart and used as the table caption, e.g. the exam term. */
  caption?: string;
  /** An earlier term to compare with: ghost bars behind the 7-step group. */
  previous?: { label: string; grades: Partial<Record<Grade, number>> } | null;
  className?: string;
  i18n?: I18n;
  thresholds: Thresholds;
  /** T5: below the fold, the bars draw bottom-up once when they scroll in (keyed per chart, e.g. `grades:02450`: picking
   * another term never replays it). Omit for no reveal. */
  revealKey?: string;
}) {
  const hatch = useId();
  const dots = useId();
  const t = i18n.t.grades;
  caption ??= t.caption;
  const groups: Group[] = [];
  if (grades) {
    const bars = GRADE_STEPS.map((g) => ({ label: g, count: grades[g] ?? 0, fail: g === "00" || g === "-3" }));
    if (bars.some((b) => b.count > 0)) groups.push({ name: t.scale, bars });
  }
  if (passFail && passFail.passed + passFail.failed > 0) {
    groups.push({
      name: t.passFail,
      bars: [
        { label: t.pass, count: passFail.passed, fail: false, pass: true },
        { label: t.fail, count: passFail.failed, fail: true },
      ],
    });
  }
  const cols = grades ? GRADE_STEPS.length : 2;
  const ghostCounts = previous ? GRADE_STEPS.map((g) => previous.grades[g] ?? 0) : [];
  const ghostN = ghostCounts.reduce((s, c) => s + c, 0);
  const scaleN = groups[0]?.name === t.scale ? groups[0].bars.reduce((s, b) => s + b.count, 0) : 0;
  // Shares only from `minShareN` students, in both terms, as everywhere else on the page.
  const ghost = ghostN >= thresholds.minShareN && scaleN >= thresholds.minShareN ? ghostCounts.map((c) => (c / ghostN) * 100) : null;

  let body;
  if (hidden) {
    body = <Note>{t.hidden}</Note>;
  } else if (groups.length === 0) {
    body = <Note>{t.none}</Note>;
  } else {
    body = groups.map((group) => {
      const counts = group.bars.map((b) => b.count);
      const n = counts.reduce((s, c) => s + c, 0);
      const pct = percentShares(counts);
      const ghosts = group.name === t.scale ? ghost : null;
      // With ghosts both terms share one scale, in % of their own n; otherwise bars are relative to the most common grade.
      const unit = (c: number) => (ghosts ? (c / n) * 100 : c);
      const max = Math.max(...counts.map(unit), ...(ghosts ?? []));
      return (
        <div key={group.name} className="mt-4 first:mt-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span className="text-caption">{group.name}</span>
            <SampleSize n={n} one={i18n.t.units.student[0]} other={i18n.t.units.student[1]} i18n={i18n} thresholds={thresholds} />
          </div>
          <Bars revealKey={revealKey && `${revealKey}:${group.name}`} className={cn("grid gap-1 sm:gap-2", !grades && "max-w-48")} cols={cols}>
            {group.bars.map((b, i) => {
              const h = b.count === 0 ? 0 : Math.max((unit(b.count) / max) * 100, b.fail ? MIN_FAIL_BAR : MIN_BAR);
              const g = ghosts ? (ghosts[i] / max) * 100 : 0;
              return (
                <div key={b.label} className="flex min-w-0 flex-col items-center">
                  <span className="text-caption tabular-nums">{n < thresholds.minShareN ? b.count : shareLabel(b.count, pct[i])}</span>
                  <svg className="mt-1 h-24 w-full border-b sm:h-32 lg:h-44">
                    {/* Percent units, no viewBox: the patterns below stay in screen pixels (dots round, stripes even). */}
                    {g > 0 && <rect x="6%" y={`${100 - g}%`} width="88%" height={`${g}%`} rx="3" className="fill-none stroke-muted-foreground/60" strokeWidth={1} strokeDasharray="3 2" />}
                    <rect
                      x="16%"
                      rx="3"
                      y={`${100 - h}%`}
                      width="68%"
                      height={`${h}%`}
                      className={b.fail ? "stroke-chart-fail" : b.pass ? "stroke-chart-pass" : "fill-chart-bar"}
                      fill={b.fail ? `url(#${hatch})` : b.pass ? `url(#${dots})` : undefined}
                      strokeWidth={b.fail || b.pass ? 1.5 : undefined}
                    />
                  </svg>
                  <span className="mt-1 font-mono text-label font-medium">{b.label}</span>
                  {n >= thresholds.minShareN && (
                    <span className="text-caption font-normal text-muted-foreground tabular-nums">{b.count}</span>
                  )}
                </div>
              );
            })}
          </Bars>
        </div>
      );
    });
  }

  return (
    <figure className={cn("min-w-0", className)}>
      <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-medium">{caption}</span>
        {groups.length > 0 && !hidden && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption font-normal text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <svg aria-hidden viewBox="0 0 12 12" className="size-3 border border-chart-fail">
                <rect width="12" height="12" fill={`url(#${hatch})`} />
              </svg>
              {t.hatched}
            </span>
            {groups.some((g) => g.bars.some((b) => b.pass)) && (
              <span className="inline-flex items-center gap-1.5">
                <svg aria-hidden viewBox="0 0 12 12" className="size-3 border border-chart-pass">
                  <rect width="12" height="12" fill={`url(#${dots})`} />
                </svg>
                {t.dotted}
              </span>
            )}
            {ghost && previous && (
              <span className="inline-flex items-center gap-1.5">
                <svg aria-hidden viewBox="0 0 12 12" className="size-3">
                  <rect x="0.5" y="0.5" width="11" height="11" rx="2" className="fill-none stroke-muted-foreground" strokeDasharray="3 2" />
                </svg>
                {t.previous(previous.label)}
              </span>
            )}
            <span>{ghost ? t.scaledShares : t.scaled}</span>
          </span>
        )}
      </figcaption>
      {/* One hatch and one dot definition per chart (userSpaceOnUse: pixel-sized, whatever the bar) */}
      <svg width="0" height="0" className="absolute" aria-hidden>
        <defs>
          <pattern id={hatch} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="4" className="fill-chart-fail/20" />
            <rect width="2" height="4" className="fill-chart-fail" />
          </pattern>
          {/* Pass in a pass/fail group: its own tone (green) and a dotted fill, so it never reads as a 7-step bar (spec §5 #18) */}
          <pattern id={dots} width="5" height="5" patternUnits="userSpaceOnUse">
            <rect width="5" height="5" className="fill-chart-pass/20" />
            <circle cx="2.5" cy="2.5" r="1.3" className="fill-chart-pass" />
          </pattern>
        </defs>
      </svg>
      {body}
      {/* sr-only on a wrapper: tables ignore width, so an sr-only table can widen the page. */}
      {groups.length > 0 && !hidden && (
        <div className="sr-only">
          <table className="whitespace-normal">
            <caption>{caption}</caption>
            <thead>
              <tr>
                <th scope="col">{t.colGrade}</th>
                <th scope="col">{t.colStudents}</th>
                <th scope="col">{t.colShare}</th>
              </tr>
            </thead>
            {groups.map((group) => {
              const pct = percentShares(group.bars.map((b) => b.count));
              const n = group.bars.reduce((s, b) => s + b.count, 0);
              return (
                <tbody key={group.name}>
                  <tr>
                    <th scope="rowgroup" colSpan={3}>
                      {t.groupRow(group.name, n.toLocaleString(i18n.tag))}
                    </th>
                  </tr>
                  {group.bars.map((b, i) => (
                    <tr key={b.label}>
                      <th scope="row">{b.label}</th>
                      <td>{b.count}</td>
                      <td>{n < thresholds.minShareN ? t.tooFew : shareLabel(b.count, pct[i])}</td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </figure>
  );
}

/** The bars of one group (decorative: the sr-only table carries the numbers), wiped in bottom-up once with a `revealKey`. */
function Bars({ revealKey, className, cols, children }: { revealKey?: string; className: string; cols: number; children: ReactNode }) {
  const style = { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` };
  return revealKey ? (
    <RevealOnce k={revealKey} data-reveal-dir="up" aria-hidden className={className} style={style}>
      {children}
    </RevealOnce>
  ) : (
    <div aria-hidden className={className} style={style}>
      {children}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed px-4 py-6 text-caption font-normal text-muted-foreground">{children}</p>;
}
