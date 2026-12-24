import { CheckIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ComparedTag } from "@/components/compared-tag";
import { CourseCode } from "@/components/course-code";
import { GradeBars } from "@/components/grade-distribution";
import { LinkPending } from "@/components/link-pending";
import { CourseTransition, TO_COURSE } from "@/components/motion/view-transition";
import { Rating } from "@/components/rating";
import { WorkloadTag } from "@/components/workload-tag";
import type { CourseHit } from "@/lib/api/client";
import { countText, ects, fill, fixed, percent, whenParts } from "@/lib/format";
import { type GradeCounts, gradeView } from "@/lib/grades";
import type { PartLabels, Unit } from "@/lib/i18n";
import { level, type MetricLimits } from "@/lib/levels";

/** "✓ In plan" in the head of a card. */
export function CardStatus({ children }: { children: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-1 text-small font-semibold text-good-text">
      <CheckIcon aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
      <span className="truncate">{children}</span>
    </span>
  );
}

/** The title in the reader's language. A short last word ("1", "II") stays with the word before it. */
export const hitTitle = (c: Pick<CourseHit, "code" | "title_en" | "title_da">, locale: "en" | "da"): string =>
  ((locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? c.code).replace(/ (\S{1,3})$/, "\u00a0$1");

/** "Spring · Tue 13–17 · BSc" */
export function whenLine(c: Pick<CourseHit, "offered_periods" | "slots" | "schedule_groups" | "level">, labels: PartLabels, withLevel = true): string {
  const { periods, time } = whenParts(c, labels);
  return [periods, time, withLevel && c.level.map((l) => labels.levels[l] ?? l).join(", ")].filter(Boolean).join(" · ");
}

/** How many people a number comes from, for its tooltip (UX-05): cards and rows do not print it. */
export function basedOn(n: number | null | undefined, unit: Unit, labels: PartLabels): string | undefined {
  return n == null ? undefined : fill(labels.basedOn, { n: countText(n, unit, labels.tag) });
}

/**
 * A course in a list: what it is, when it runs, what students say and how the grades are. The title is the card's one
 * link, stretched over the whole card; the buttons in the corner and at the foot stand above it. A phone (and a tablet)
 * shows less: no rating, no bars. Low and High are written only for what stands out.
 */
export function CourseCard({
  c,
  counts = c.grade_counts,
  limits,
  minStudents,
  labels,
  status,
  because,
  corner,
  foot,
  transitionName = false,
}: {
  /** With `include: ["grade_counts"]` the search and the recommendations send the grades for the small bars too. */
  c: CourseHit;
  /** Students per grade, when they come from somewhere else. Without any the numbers stand alone. */
  counts?: GradeCounts | null;
  /** `get_dataset_info().metric_limits`. */
  limits: readonly MetricLimits[];
  /** `thresholds.minShareN`: below it there are too few grades to show. */
  minStudents: number;
  labels: PartLabels;
  /** Where the course is in your plan, e.g. "In plan"; or a part that says it, for what only the browser knows. */
  status?: ReactNode;
  /** Why it is shown. */
  because?: ReactNode;
  /** Buttons in the top right corner: the bookmark, the menu. */
  corner?: ReactNode;
  /** A row at the end of the card. */
  foot?: ReactNode;
  /** Name the code and the title for the card → course morph (T2). Only ONE list per page may opt in: the same
   * course in two named lists makes the browser skip the transition (docs/design/view-transitions.md). */
  transitionName?: boolean;
}) {
  const vt = (part: "code" | "title", node: ReactNode) => (transitionName ? <CourseTransition code={c.code} part={part}>{node}</CourseTransition> : node);
  return (
    // Press (T29): the card shrinks only while its title link is pressed. On the li, not on the link: a scale on the link
    // would make it the containing block of its stretched ::after, and a press outside the title would lose the click.
    <li className="relative flex min-w-0 flex-col rounded-xl border bg-card pt-1.5 pr-2 pb-3.5 pl-4 transition-[border-color,box-shadow,scale] duration-150 hover:border-input hover:shadow-low motion-safe:has-[[data-card-link]:active]:scale-[.985] lg:min-h-64 lg:pt-2 lg:pb-4">
      <div className="flex min-h-11 items-center gap-2 lg:min-h-9">
        {vt("code", <CourseCode code={c.code} />)}
        {c.ects != null && <span className="text-detail whitespace-nowrap text-muted-foreground tabular-nums">{ects(c.ects, labels.tag)} ECTS</span>}
        {typeof status === "string" ? status && <CardStatus>{status}</CardStatus> : status}
        {c.discontinued && <span className="min-w-0 text-small leading-tight text-muted-foreground">{labels.stopped}</span>}
        {corner && <div className="relative z-10 ml-auto flex shrink-0 items-center">{corner}</div>}
      </div>
      <div className="flex grow flex-col gap-0.5 pr-2 lg:gap-1 lg:pt-1.5">
        {/* No prefetch: the link is stretched over the card, so a hover anywhere on it would render the course page server-side. */}
        <Link
          prefetch={false}
          href={`${labels.base}/course/${c.code}`}
          transitionTypes={[TO_COURSE]}
          data-card-link
          className="text-course text-pretty outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-3 focus-visible:after:outline-ring"
        >
          {vt("title", <span className="line-clamp-2 w-fit">{hitTitle(c, labels.locale)}</span>)}
          <LinkPending />
        </Link>
        <p className="truncate text-detail text-muted-foreground">{whenLine(c, labels)}</p>
        {because && <div className="text-small text-muted-foreground">{because}</div>}
        <Numbers c={c} counts={counts} limits={limits} minStudents={minStudents} labels={labels} />
      </div>
      {foot && <div className="relative z-10 mt-3 mr-2 border-t pt-3">{foot}</div>}
    </li>
  );
}

function Numbers({ c, counts, limits, minStudents, labels }: { c: CourseHit; counts?: GradeCounts | null; limits: readonly MetricLimits[]; minStudents: number; labels: PartLabels }) {
  const { tag } = labels;
  const view = gradeView({ state: c.grade_state, students: c.grade_students, avg_grade: c.avg_grade, pass_pct: c.pass_pct }, minStudents);
  const average = fixed(c.avg_grade, 1, tag);
  const pass = percent(c.pass_pct, tag);
  const metric = view === "pass_fail" ? "pass_pct" : "avg_grade";
  const word = <ComparedTag metric={metric} value={c[metric]} sample={c.grade_students} limits={limits} labels={labels} hideNormal />;
  // On a phone the number of answers is not there, so "Small sample" would not say what it belongs to: left out.
  const few = level(limits, "workload", c.workload, c.votes) === "small_sample";
  const students = view === "shown" || view === "pass_fail" ? basedOn(c.grade_students, labels.chart.students, labels) : undefined;
  const missing = view === "hidden" ? labels.hidden : view === "few" ? labels.few : labels.noGrades;
  const why = view === "hidden" ? labels.hiddenLong : view === "few" ? labels.few : labels.noGrades;
  return (
    <div className="mt-auto">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2 lg:pt-3">
        <Rating value={c.rating} votes={c.votes} minAnswers={minStudents} labels={labels} className="max-lg:hidden" />
        <span title={basedOn(c.votes, labels.answers, labels)} className={few ? "flex max-lg:hidden" : "flex"}>
          <WorkloadTag value={c.workload} answers={c.votes} limits={limits} labels={labels} long look="flat" />
        </span>
        <p title={students} className="flex items-center gap-2 text-detail tabular-nums max-lg:ml-auto lg:hidden">
          {view === "shown" ? (
            <>
              {word}
              <span>
                <span className="text-number-sm">{average}</span> <span className="text-muted-foreground">{labels.averageShort}</span>
              </span>
            </>
          ) : view === "pass_fail" ? (
            <>
              {word}
              <span>
                <span className="text-number-sm">{pass}</span> <span className="text-muted-foreground">{labels.pass}</span>
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">{missing}</span>
          )}
        </p>
      </div>
      <div className="mt-1 flex h-[4.5rem] items-end justify-between gap-3 border-t pt-2 max-lg:hidden">
        {view === "shown" ? (
          <>
            {counts && <GradeBars counts={counts} labels={labels} />}
            <div title={students} className="ml-auto flex flex-col items-end text-right tabular-nums">
              <p className="flex items-center gap-2">
                {word}
                <span className="text-number-sm">{average}</span>
              </p>
              <p className="text-small text-muted-foreground">{pass ? fill(labels.averagePass, { n: pass }) : labels.average}</p>
            </div>
          </>
        ) : view === "pass_fail" ? (
          <>
            <p className="text-detail whitespace-nowrap text-muted-foreground">{labels.passFail}</p>
            <div title={students} className="flex flex-col items-end text-right tabular-nums">
              <p className="flex items-center gap-2 whitespace-nowrap">
                {word}
                <span className="text-number-sm">{pass}</span>
              </p>
              <p className="text-small text-muted-foreground">{labels.pass}</p>
            </div>
          </>
        ) : (
          <p className="self-center text-detail text-muted-foreground">{why}</p>
        )}
      </div>
    </div>
  );
}
