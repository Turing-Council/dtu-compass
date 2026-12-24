import { CheckIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ComparedTag } from "@/components/compared-tag";
import { CourseCode } from "@/components/course-code";
import { basedOn, hitTitle, whenLine } from "@/components/course-card";
import { LinkPending } from "@/components/link-pending";
import { CourseTransition, TO_COURSE } from "@/components/motion/view-transition";
import { WorkloadTag } from "@/components/workload-tag";
import type { CourseHit } from "@/lib/api/client";
import { fixed, percent } from "@/lib/format";
import { gradeView } from "@/lib/grades";
import type { PartLabels } from "@/lib/i18n";
import type { MetricLimits } from "@/lib/levels";
import { cn } from "@/lib/utils";

type Numbers = {
  c: CourseHit;
  /** `get_dataset_info().metric_limits`. */
  limits: readonly MetricLimits[];
  /** `thresholds.minShareN`: below it there are too few grades to show. */
  minStudents: number;
  labels: PartLabels;
};

/**
 * What stands on a row: code, title and when, then how much work and the grades. Shared by `CourseRow` and the search
 * window, whose rows are lines of a listbox and not links of their own (quickSearch in app/(search)/search/actions.tsx).
 * In a narrow list (a `@container/rows` under 29rem: the home page at 1024 px) the name gets the room and the word beside the
 * average goes.
 */
export function CourseRowBody({ c, limits, minStudents, labels, code = <CourseCode code={c.code} />, title, because, numbers = true }: Numbers & { code?: ReactNode; title: ReactNode; because?: ReactNode; numbers?: boolean }) {
  const { tag } = labels;
  const view = gradeView({ state: c.grade_state, students: c.grade_students, avg_grade: c.avg_grade, pass_pct: c.pass_pct }, minStudents);
  const metric = view === "shown" ? "avg_grade" : view === "pass_fail" ? "pass_pct" : null;
  const word = view === "few" ? labels.fewShort : view === "hidden" ? labels.hiddenShort : labels.new;
  return (
    <div className="flex min-w-0 grow flex-col gap-x-3.5 gap-y-1 @max-[29rem]/rows:gap-x-2.5 lg:min-h-[2.625rem] lg:flex-row lg:items-center">
      <div className="flex min-w-0 items-center gap-2 lg:contents">
        {code}
        <span className="min-w-0 truncate text-detail text-muted-foreground lg:hidden">{whenLine(c, labels, false)}</span>
      </div>
      <div className="min-w-0 lg:grow">
        {title}
        <p className="truncate text-detail text-muted-foreground max-lg:hidden">{whenLine(c, labels)}</p>
        {because && <div className="text-small text-muted-foreground">{because}</div>}
      </div>
      {numbers && (
        <div data-numbers className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-small tabular-nums lg:shrink-0 lg:flex-nowrap lg:gap-x-3.5 @max-[29rem]/rows:lg:gap-x-2.5">
          <span title={basedOn(c.votes, labels.answers, labels)} className="lg:min-w-19">
            <span className="sr-only">{labels.metrics.workload}: </span>
            {c.workload == null ? (
              <span className="sr-only">{labels.noRating}</span>
            ) : (
              <WorkloadTag value={c.workload} answers={c.votes} limits={limits} labels={labels} look="flat" />
            )}
          </span>
          <span title={metric ? basedOn(c.grade_students, labels.chart.students, labels) : undefined} className="flex items-center gap-1.5 lg:min-w-24 lg:justify-end @max-[29rem]/rows:lg:min-w-17">
            {metric ? (
              <>
                <ComparedTag metric={metric} value={c[metric]} sample={c.grade_students} limits={limits} labels={labels} hideNormal look="flat" className="@max-[29rem]/rows:hidden" />
                <span className="whitespace-nowrap">
                  <span className="text-course">{metric === "pass_pct" ? percent(c.pass_pct, tag) : fixed(c.avg_grade, 1, tag)}</span>{" "}
                  <span className={metric === "pass_pct" ? "text-small text-muted-foreground" : "sr-only"}>{metric === "pass_pct" ? labels.pass : labels.average}</span>
                </span>
              </>
            ) : (
              <span className="text-detail text-muted-foreground">{word}</span>
            )}
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * A course as one line of a list: code, title and when, then how much work and the average grade. The title is the
 * row's one link, stretched over the row; a button (`add`) stands above it. On a phone each row is a small card.
 */
export function CourseRow({
  c,
  limits,
  minStudents,
  labels,
  here,
  chosen,
  because,
  add,
  transitionName = false,
}: Numbers & {
  /** The row whose course is open beside the list. */
  here?: boolean;
  /** Already picked: says so instead of the numbers. */
  chosen?: boolean;
  /** Why it is shown. */
  because?: ReactNode;
  /** A button at the end, e.g. "Add". */
  add?: ReactNode;
  /** Name the code and the title for the row → course morph (T2). Only ONE list per page may opt in (see CourseCard). */
  transitionName?: boolean;
}) {
  const vt = (part: "code" | "title", node: ReactNode) => (transitionName ? <CourseTransition code={c.code} part={part}>{node}</CourseTransition> : node);
  return (
    <li
      aria-current={here ? "true" : undefined}
      className={cn(
        "relative bg-card max-lg:rounded-xl max-lg:border max-lg:px-3.5 max-lg:py-2.5 lg:px-5 lg:py-1.5 lg:not-last:border-b lg:hover:bg-accent",
        here && "bg-muted before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-primary max-lg:before:rounded-l-xl lg:hover:bg-muted",
      )}
    >
      <div className="flex items-center gap-3.5">
        <CourseRowBody
          c={c}
          limits={limits}
          minStudents={minStudents}
          labels={labels}
          code={vt("code", <CourseCode code={c.code} />)}
          title={
            <Link prefetch={false} href={`${labels.base}/course/${c.code}`} transitionTypes={[TO_COURSE]} className="-my-px block py-px text-body font-medium outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring max-lg:after:rounded-xl lg:truncate">
              {vt("title", <span className="[overflow-wrap:anywhere]">{hitTitle(c, labels.locale)}</span>)}
              <LinkPending />
            </Link>
          }
          because={because}
          numbers={!chosen}
        />
        {chosen && (
          <span className="flex shrink-0 items-center gap-1 text-small font-semibold text-good-text">
            <CheckIcon aria-hidden strokeWidth={1.75} className="size-4" />
            {labels.chosen}
          </span>
        )}
        {add && !chosen && <div className="relative z-10 shrink-0">{add}</div>}
      </div>
    </li>
  );
}
