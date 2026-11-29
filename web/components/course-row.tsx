import Link from "next/link";
import type { ReactNode } from "react";
import { MIN_SHARE_N } from "@/components/grade-distribution";
import { SMALL_SAMPLE } from "@/components/sample-size";
import type { CourseHit } from "@/lib/api/client";
import { ects, fixed, periodLabel, slotTimes } from "@/lib/format";

/** Column template shared by the header row and every result row (desktop). */
export const ROW_GRID =
  "lg:grid lg:grid-cols-[minmax(0,1fr)_2.5rem_9.5rem_repeat(4,5.25rem)] lg:items-baseline lg:gap-x-4";

/** Header for the result list on wide screens; each row also labels its own cells for small screens and screen readers. */
export function CourseRowHeader() {
  return (
    <div aria-hidden className={`label-mono hidden border-b pb-2 text-muted-foreground ${ROW_GRID}`}>
      <span>Course</span>
      <span className="text-right">ECTS</span>
      <span>When</span>
      <span className="text-right">Rating</span>
      <span className="text-right">Workload</span>
      <span className="text-right">Pass rate</span>
      <span className="text-right">Avg grade</span>
    </div>
  );
}

/**
 * One search result as a dense, timetable-like row with a single link. Slots are decoded into days and
 * times. Missing numbers say "No data" (never 0), pass/fail courses say so, and every number carries
 * its sample size with its unit and a text marker below SMALL_SAMPLE (UX-05).
 */
export function CourseRow({ c }: { c: CourseHit }) {
  const hidden = c.grade_state === "hidden";
  const passFail = c.grading_scale?.toLowerCase().includes("pass") && c.avg_grade == null;
  const few = c.students_per_term != null && c.students_per_term < MIN_SHARE_N;
  const times = slotTimes(c.slots);
  return (
    <li className={`border-b py-3 ${ROW_GRID}`}>
      <Link href={`/course/${c.code}`} className="group block min-w-0 rounded-sm">
        <span className="label-mono mr-2 text-muted-foreground">{c.code}</span>
        <span className="font-medium [overflow-wrap:anywhere] group-hover:underline">{c.title_en ?? c.title_da ?? c.code}</span>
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
        <Metric label="Rating" value={fixed(c.rating)} unit="/5" n={c.votes} unitWord="responses" />
        <Metric label="Workload" value={fixed(c.workload)} unit="/5" n={c.votes} unitWord="responses" />
        <Metric
          label="Pass rate"
          value={hidden || few ? null : fixed(c.pass_pct, 0)}
          missing={hidden ? "Hidden" : few ? "Too few" : undefined}
          unit="%"
          n={c.students_per_term}
          unitWord="students per term"
        />
        <Metric
          label="Avg grade"
          value={hidden || passFail ? null : fixed(c.avg_grade)}
          missing={hidden ? "Hidden" : passFail ? "Pass/fail" : undefined}
          n={c.students_per_term}
          unitWord="students per term"
        />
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
  unitWord,
  missing,
}: {
  label: string;
  value: string | null;
  unit?: string;
  n: number | null;
  unitWord: string;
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
          {n.toLocaleString("en")} {unitWord}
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
