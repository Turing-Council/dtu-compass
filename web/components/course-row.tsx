import Link from "next/link";
import type { ReactNode } from "react";
import { MIN_SHARE_N } from "@/components/grade-distribution";
import { SMALL_SAMPLE } from "@/components/sample-size";
import type { CourseHit } from "@/lib/api/client";
import { ects, fixed, periodLabel, slotTimes } from "@/lib/format";

/** Column template shared by the header row and every result row (desktop). */
export const ROW_GRID =
  "lg:grid lg:grid-cols-[minmax(0,1fr)_2.5rem_9.5rem_repeat(4,5.25rem)] lg:items-baseline lg:gap-x-4";

/** Sample-size units: `full` for screen readers, `short` shown once in the header (wide) or per cell (narrow). */
const RESPONSES = { full: "responses", short: "responses" };
const STUDENTS = { full: "students per term", short: "students" };

/** Header for the result list on wide screens; it carries the sample-size units so rows show just the numbers. */
export function CourseRowHeader() {
  return (
    <div aria-hidden className={`label-mono hidden border-b pb-2 text-muted-foreground ${ROW_GRID}`}>
      <span>Course</span>
      <span className="text-right">ECTS</span>
      <span>When</span>
      <HeaderCell label="Rating" unit={RESPONSES} />
      <HeaderCell label="Workload" unit={RESPONSES} />
      <HeaderCell label="Pass rate" unit={STUDENTS} />
      <HeaderCell label="Avg grade" unit={STUDENTS} />
    </div>
  );
}

function HeaderCell({ label, unit }: { label: string; unit: { full: string; short: string } }) {
  return (
    <span className="text-right" title={`Sample size: ${unit.full}`}>
      {label}
      <span className="block font-normal opacity-70">{unit.short}</span>
    </span>
  );
}

/**
 * One search result as a dense, timetable-like row with a single link. Slots are decoded into days and
 * times. Missing numbers say "No data" (never 0), pass/fail courses say so, a course with no numbers at
 * all says it once, and every number carries its sample size (unit in the header on wide screens, in
 * the cell on small ones and for screen readers) with a text marker below SMALL_SAMPLE (UX-05).
 */
export function CourseRow({ c }: { c: CourseHit }) {
  const hidden = c.grade_state === "hidden";
  const passFail = c.grading_scale?.toLowerCase().includes("pass") && c.avg_grade == null;
  const few = c.students_per_term != null && c.students_per_term < MIN_SHARE_N;
  const times = slotTimes(c.slots);
  const noNumbers = !hidden && [c.rating, c.workload, c.pass_pct, c.avg_grade].every((v) => v == null);
  return (
    <li className={`border-b py-3 ${ROW_GRID}`}>
      <Link href={`/course/${c.code}`} className="group block min-w-0 rounded-sm text-pretty">
        <span className="label-mono mr-2 text-muted-foreground">{c.code}</span>
        <span className="font-medium [overflow-wrap:anywhere] group-hover:underline">
          {/* Keep a short last word ("1", "II") with the word before it: no orphaned digit on its own line. */}
          {(c.title_en ?? c.title_da ?? c.code).replace(/ (\S{1,3})$/, " $1")}
        </span>
        {c.discontinued && <span className="ml-2 label-mono text-muted-foreground">Discontinued</span>}
      </Link>
      <dl className="contents">
        <Cell label="ECTS" className="lg:text-right">
          {ects(c.ects) ?? <Missing />}
        </Cell>
        <Cell label="When" className="text-caption">
          {c.offered_periods.length || times.length ? (
            <>
              <span className="text-muted-foreground lg:block">{c.offered_periods.map(periodLabel).join(", ")}</span>
              {times.length > 0 && <span className="ml-1.5 lg:ml-0 lg:block lg:whitespace-nowrap">{times.join(" · ")}</span>}
            </>
          ) : (
            <Missing text="Not published" />
          )}
        </Cell>
        {noNumbers ? (
          <div className="mt-2 lg:col-span-4 lg:mt-0 lg:text-right">
            <dt className="sr-only">Grades and evaluations</dt>
            <dd>
              <Missing text="No grades or evaluations yet" />
            </dd>
          </div>
        ) : (
          <>
            <Metric label="Rating" value={fixed(c.rating)} unit="/5" n={c.votes} nUnit={RESPONSES} />
            <Metric label="Workload" value={fixed(c.workload)} unit="/5" n={c.votes} nUnit={RESPONSES} />
            <Metric
              label="Pass rate"
              value={hidden || few ? null : fixed(c.pass_pct, 0)}
              missing={hidden ? "Hidden" : few ? "Too few" : undefined}
              unit="%"
              n={c.students_per_term}
              nUnit={STUDENTS}
            />
            <Metric
              label="Avg grade"
              value={hidden || passFail || few ? null : fixed(c.avg_grade)}
              missing={hidden ? "Hidden" : passFail ? "Pass/fail" : few ? "Too few" : undefined}
              n={c.students_per_term}
              nUnit={STUDENTS}
            />
          </>
        )}
      </dl>
    </li>
  );
}

function Cell({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`mt-1 inline-flex gap-1.5 pr-4 align-baseline tabular-nums lg:mt-0 lg:block lg:pr-0 ${className ?? ""}`}>
      <dt className="label-mono text-muted-foreground lg:sr-only">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Metric({
  label,
  value,
  unit,
  n,
  nUnit,
  missing,
}: {
  label: string;
  value: string | null;
  unit?: string;
  n: number | null;
  nUnit: { full: string; short: string };
  missing?: string;
}) {
  return (
    <div className="mt-2 inline-flex w-1/2 flex-col pr-4 align-top tabular-nums sm:w-1/4 lg:mt-0 lg:w-auto lg:items-end lg:pr-0">
      <dt className="label-mono text-muted-foreground lg:sr-only">{label}</dt>
      <dd className="lg:text-right">
        {value === null ? (
          <Missing text={missing ?? "No data"} />
        ) : (
          <>
            {value}
            {unit && <span className="text-caption text-muted-foreground">{unit}</span>}
          </>
        )}
      </dd>
      {value !== null && n !== null && (
        <dd className="label-mono text-muted-foreground lg:text-right">
          {n.toLocaleString("en")}
          <span className="sr-only"> {nUnit.full}</span>
          <span aria-hidden className="lg:hidden"> {nUnit.short}</span>
          {n < SMALL_SAMPLE && (
            <span className="ml-1.5 inline-flex items-center gap-1">
              <span aria-hidden className="size-1.5 rounded-full bg-warning" />
              small
            </span>
          )}
        </dd>
      )}
    </div>
  );
}

function Missing({ text = "No data" }: { text?: string }) {
  return <span className="text-caption font-normal text-muted-foreground">{text}</span>;
}
