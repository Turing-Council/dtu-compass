import type { ReactNode } from "react";
import { RevealOnce } from "@/components/reveal-once";
import { shareText } from "@/components/split-bar";
import { countText, fill, percent } from "@/lib/format";
import { barHeights, GRADE_ORDER, type GradeCounts, gradeText, gradeTotal, type GradeView, isFail, percentShares } from "@/lib/grades";
import type { PartLabels } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// How grades are spread, as bars from −3 to 12 (CRS-04). Drawn on the server, no chart library (PERF-03). The highest bar
// has the full height. Failed bars are hollow and passed bars solid, with the words below, so colour is never the only
// signal (UX-01). For a screen reader a chart is one sentence with its numbers.

type Labels = Pick<PartLabels, "chart" | "grades" | "locale" | "tag">;

/** "Grades: −3 2% (24), 00 4% (47), … Based on 1,176 grades." */
export function gradeSentence(counts: GradeCounts, labels: Labels): string {
  const n = GRADE_ORDER.map((g) => counts[g] ?? 0);
  const shares = percentShares(n);
  const list = GRADE_ORDER.map((g, i) => `${gradeText(g)} ${shareText(n[i], shares[i], labels.locale)} (${n[i].toLocaleString(labels.tag)})`).join(", ");
  return fill(labels.chart.sentence, { list, n: countText(gradeTotal(counts), labels.grades, labels.tag) });
}

const bar = (failed: boolean) => (failed ? "border-[1.5px] border-chart-fail bg-card" : "bg-chart-pass");

/** Grade bars: the small picture on a course card. */
export function GradeBars({ counts, labels, className }: { counts: GradeCounts; labels: Labels; className?: string }) {
  if (gradeTotal(counts) === 0) return null;
  return (
    <div role="img" aria-label={gradeSentence(counts, labels)} className={cn("flex h-[3.0625rem] w-[6.4375rem] items-end gap-0.5 border-b border-border-strong", className)}>
      {barHeights(counts, 5).map((h, i) => (
        <span key={GRADE_ORDER[i]} className={cn("flex-1 rounded-t-[2px]", h > 0 && bar(isFail(GRADE_ORDER[i])))} style={{ height: `${h}%` }} />
      ))}
    </div>
  );
}

/** Grade chart: every grade with its share, and which of them failed. Without a spread it says why in a grey box. */
export function GradeChart({
  view,
  counts,
  students,
  passPct,
  labels,
  revealKey,
  className,
}: {
  /** From `gradeView` (lib/grades.ts): what can be shown. */
  view: GradeView;
  counts: GradeCounts | null;
  /** Everyone with a result, for "pass or fail" and "too few". */
  students: number | null;
  passPct?: number | null;
  labels: Labels;
  /** T5: below the fold, the bars draw bottom-up once when they scroll in (keyed per chart: another term never replays it). */
  revealKey?: string;
  className?: string;
}) {
  const c = labels.chart;
  if (view === "pass_fail")
    return <Note title={c.passFail} text={passPct != null && students != null ? fill(c.passFailWhy, { share: percent(passPct, labels.tag)!, n: countText(students, c.students, labels.tag) }) : null} className={className} />;
  if (view === "few") return <Note title={c.few} text={students != null ? countText(students, c.fewWhy, labels.tag) : null} className={className} />;
  if (view === "hidden") return <Note title={c.hidden} text={c.hiddenWhy} className={className} />;
  if (view === "none" || !counts || gradeTotal(counts) === 0) return <Note title={c.none} className={className} />;

  const n = GRADE_ORDER.map((g) => counts[g] ?? 0);
  const shares = percentShares(n);
  const heights = barHeights(counts, 1.5);
  const bars = GRADE_ORDER.map((g, i) => (
    <div key={g} title={countText(n[i], labels.grades, labels.tag)} className="flex h-full min-w-0 flex-col items-center justify-end gap-1.5">
      <span className="text-detail font-semibold whitespace-nowrap">{shareText(n[i], shares[i], labels.locale)}</span>
      {/* 26 px: the share above the highest bar */}
      <span className={cn("w-full shrink-0 rounded-t-xs", heights[i] > 0 && bar(isFail(g)))} style={{ height: `calc((100% - 1.625rem) * ${heights[i] / 100})` }} />
    </div>
  ));
  const grid = "grid grid-cols-7 gap-3 lg:gap-8";
  const plot = `${grid} h-[10.375rem] border-b border-input lg:h-[14.125rem]`;
  return (
    <div role="img" aria-label={gradeSentence(counts, labels)} className={cn("flex min-w-0 flex-col gap-1.5 tabular-nums", className)}>
      {revealKey ? (
        <RevealOnce k={revealKey} data-reveal-dir="up" className={plot}>
          {bars}
        </RevealOnce>
      ) : (
        <div className={plot}>{bars}</div>
      )}
      <div className={`${grid} text-center text-detail text-muted-foreground`}>
        {GRADE_ORDER.map((g) => (
          <span key={g}>{gradeText(g)}</span>
        ))}
      </div>
      <div className={`${grid} pt-1 text-small text-muted-foreground`}>
        <span className="col-span-2 border-t-2 border-chart-fail pt-1">{c.failed}</span>
        <span className="col-span-5 border-t-2 border-chart-pass pt-1">{c.passed}</span>
      </div>
    </div>
  );
}

function Note({ title, text, className }: { title: ReactNode; text?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1 rounded-lg bg-muted px-6 py-5", className)}>
      <p className="text-body font-semibold">{title}</p>
      {text && <p className="text-detail text-muted-foreground">{text}</p>}
    </div>
  );
}
