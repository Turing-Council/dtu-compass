import Link from "next/link";
import type { ReactNode } from "react";
import { LinkPending } from "@/components/link-pending";
import { CourseTransition, TO_COURSE } from "@/components/motion/view-transition";
import type { CourseHit } from "@/lib/api/client";
import { ects, fixed, periodLabel, slotTimes } from "@/lib/format";
import { EN, type I18n } from "@/lib/i18n";
import type { Thresholds } from "@/lib/thresholds";

/** Column template shared by the header row and every result row (desktop). */
/** The row's one link, stretched over the whole row (its ::after); the row also shows its focus ring. */
const ROW_LINK = "group block min-h-6 min-w-0 rounded-sm text-pretty after:absolute after:inset-0 after:rounded-lg";

export const ROW_GRID =
  "lg:grid lg:grid-cols-[minmax(0,1fr)_2.5rem_9.5rem_repeat(4,5.25rem)] lg:items-baseline lg:gap-x-4";

type Units = { full: string; short: string };

/** Header for the result list on wide screens; it carries the sample-size units so rows show just the numbers. */
export function CourseRowHeader({ i18n = EN }: { i18n?: I18n }) {
  const r = i18n.t.searchPage.row;
  const [RESPONSES, STUDENTS]: Units[] = [
    { full: r.responsesFull, short: r.responsesShort },
    { full: r.studentsFull, short: r.studentsShort },
  ];
  return (
    <div aria-hidden className={`label-mono hidden px-4 pb-2 text-muted-foreground ${ROW_GRID}`}>
      <span>{r.course}</span>
      <span className="text-right">{r.ects}</span>
      <span>{r.when}</span>
      <HeaderCell label={r.rating} unit={RESPONSES} i18n={i18n} />
      <HeaderCell label={r.workload} unit={RESPONSES} i18n={i18n} />
      <HeaderCell label={r.passRate} unit={STUDENTS} i18n={i18n} />
      <HeaderCell label={r.avgGrade} unit={STUDENTS} i18n={i18n} />
    </div>
  );
}

function HeaderCell({ label, unit, i18n }: { label: string; unit: Units; i18n: I18n }) {
  return (
    <span className="text-right" title={i18n.t.units.sampleSizeTitle(unit.full)}>
      {label}
      <span className="block font-normal">{unit.short}</span>
    </span>
  );
}

/**
 * One search result as a glass row card (mono code chip, title, ECTS tag, numbers with `n = …`) with a single link. Slots are decoded into days and
 * times. Missing numbers say "No data" (never 0), pass/fail courses say so, a course with no numbers at
 * all says it once, and every number carries its sample size (unit in the header on wide screens, in
 * the cell on small ones and for screen readers) with a text marker below `thresholds.smallSample` (UX-05).
 */
export function CourseRow({
  c,
  i18n = EN,
  rank,
  plainLink,
  thresholds,
  children,
  transitionName = false,
}: {
  c: CourseHit;
  i18n?: I18n;
  rank?: number;
  /** A plain <a>: for markup a server function hands to the HTML renderer directly (/discover without JS), where Next's Link can't run. Otherwise a Link without prefetch (the link is stretched over the row). */
  plainLink?: boolean;
  /** From get_dataset_info (`getThresholds()`, lib/thresholds.ts). Sample data passes FALLBACK_THRESHOLDS. */
  thresholds: Thresholds;
  /** Extra lines under the title (/discover: why it was suggested). Plain text: the title link is stretched over the row. */
  children?: ReactNode;
  /** Name the code chip and title for the row → course morph (T2). Only ONE list per page may opt in (see CourseCard). */
  transitionName?: boolean;
}) {
  const { t, tag, href } = i18n;
  const r = t.searchPage.row;
  const [RESPONSES, STUDENTS]: Units[] = [
    { full: r.responsesFull, short: r.responsesShort },
    { full: r.studentsFull, short: r.studentsShort },
  ];
  const hidden = c.grade_state === "hidden";
  const passFail = c.grading_scale?.toLowerCase().includes("pass") && c.avg_grade == null;
  const few = c.students_per_term != null && c.students_per_term < thresholds.minShareN;
  const times = slotTimes(c.slots, t.days);
  const noNumbers = !hidden && [c.rating, c.workload, c.pass_pct, c.avg_grade].every((v) => v == null);
  const vt = (part: "code" | "title", node: ReactNode) => (transitionName ? <CourseTransition code={c.code} part={part}>{node}</CourseTransition> : node);
  const title = (
    <>
      {rank !== undefined && <span className="label-mono mr-2 tabular-nums">{rank}.</span>}
      {vt("code", <span className="label-mono mr-2 inline-block rounded-md border bg-muted px-1.5 py-0.5">{c.code}</span>)}
      {vt(
        "title",
        <span className="font-medium [overflow-wrap:anywhere] group-hover:underline">
          {/* Keep a short last word ("1", "II") with the word before it: no orphaned digit on its own line. */}
          {((i18n.locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? c.code).replace(/ (\S{1,3})$/, " $1")}
        </span>,
      )}
      {c.discontinued && <span className="ml-2 label-mono text-muted-foreground">{t.course.discontinued}</span>}
    </>
  );
  return (
    // The whole row is the link (T8: the title link is stretched over it). It presses only while that link is pressed (T29).
    <li className={`glass relative mb-2 rounded-lg border px-4 py-3 transition-[color,background-color,border-color,scale] duration-150 hover:border-border-hover hover:bg-glass-hover has-[a:focus-visible]:border-ring has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring motion-safe:has-[a[data-row-link]:active]:scale-[.985] ${ROW_GRID}`}>
      <div className="min-w-0">
        {plainLink ? (
          <a href={href(`/course/${c.code}`)} data-row-link className={ROW_LINK}>
            {title}
          </a>
        ) : (
          <Link prefetch={false} href={href(`/course/${c.code}`)} transitionTypes={[TO_COURSE]} data-row-link className={ROW_LINK}>
            {title}
            <LinkPending />
          </Link>
        )}
        {children}
      </div>
      <dl className="contents">
        <Cell label={r.ects} className="lg:text-right">
          {c.ects != null ? <span className="label-mono rounded-md border px-1.5 py-0.5">{ects(c.ects, tag)}</span> : <Missing text={t.common.noData} />}
        </Cell>
        <Cell label={r.when} className="text-caption">
          {c.offered_periods.length || times.length ? (
            <>
              <span className="text-muted-foreground lg:block">{c.offered_periods.map((p) => periodLabel(p, t.periods)).join(", ")}</span>
              {times.length > 0 && <span className="ml-1.5 lg:ml-0 lg:block lg:whitespace-nowrap">{times.join(" · ")}</span>}
            </>
          ) : (
            <Missing text={r.notPublished} />
          )}
        </Cell>
        {noNumbers ? (
          <div className="mt-2 lg:col-span-4 lg:mt-0 lg:text-right">
            <dt className="sr-only">{r.gradesAndEvals}</dt>
            <dd>
              <Missing text={r.none} />
            </dd>
          </div>
        ) : (
          <>
            <Metric label={r.rating} value={fixed(c.rating, 1, tag)} unit="/5" n={c.votes} nUnit={RESPONSES} i18n={i18n} smallBelow={thresholds.smallSample} />
            <Metric label={r.workload} value={fixed(c.workload, 1, tag)} unit="/5" n={c.votes} nUnit={RESPONSES} i18n={i18n} smallBelow={thresholds.smallSample} />
            <Metric
              label={r.passRate}
              value={hidden || few ? null : fixed(c.pass_pct, 0, tag)}
              missing={hidden ? r.hidden : few ? r.tooFew : undefined}
              i18n={i18n}
              smallBelow={thresholds.smallSample}
              unit="%"
              n={c.students_per_term}
              nUnit={STUDENTS}
            />
            <Metric
              label={r.avgGrade}
              value={hidden || passFail || few ? null : fixed(c.avg_grade, 1, tag)}
              missing={hidden ? r.hidden : passFail ? r.passFailShort : few ? r.tooFew : undefined}
              i18n={i18n}
              smallBelow={thresholds.smallSample}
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
  i18n,
  smallBelow,
}: {
  label: string;
  value: string | null;
  unit?: string;
  n: number | null;
  nUnit: Units;
  missing?: string;
  i18n: I18n;
  smallBelow: number;
}) {
  return (
    <div className="mt-2 inline-flex w-1/2 flex-col pr-4 align-top tabular-nums sm:w-1/4 lg:mt-0 lg:w-auto lg:items-end lg:pr-0">
      <dt className="label-mono text-muted-foreground lg:sr-only">{label}</dt>
      <dd className="lg:text-right">
        {value === null ? (
          <Missing text={missing ?? i18n.t.common.noData} />
        ) : (
          <>
            {value}
            {unit && <span className="text-caption text-muted-foreground">{unit}</span>}
          </>
        )}
      </dd>
      {value !== null && n !== null && (
        <dd className="label-mono text-muted-foreground lg:text-right">
          <span className="normal-case">n = </span>
          {n.toLocaleString(i18n.tag)}
          <span className="sr-only"> {nUnit.full}</span>
          <span aria-hidden className="lg:hidden"> {nUnit.short}</span>
          {n < smallBelow && (
            <span className="ml-1.5 inline-flex items-center gap-1">
              <span aria-hidden className="size-1.5 rounded-full bg-warning" />
              {i18n.t.sample.smallShort}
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
