import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { CourseHit } from "@/lib/api/client";
import { ects, fixed, periodLabel, slotTimes } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import type { Thresholds } from "@/lib/thresholds";

/**
 * One search result as a glass card: mono code chip and ECTS tag, title (the card's one link, stretched over it),
 * when it runs, then the numbers in two groups that each end in their own `n = …` with its unit (UX-05): grade
 * and pass rate (students per term), rating and workload (responses). Same states as CourseRow: withheld,
 * too few, pass/fail and missing numbers say so in words, never 0; a small sample gets a text marker.
 */
export function CourseCard({
  c,
  i18n,
  thresholds,
  rank,
  plainLink,
  children,
  actions,
}: {
  c: CourseHit;
  i18n: I18n;
  thresholds: Thresholds;
  /** Position in a ranked list (/discover). */
  rank?: number;
  /** A plain <a>: for markup a server function hands straight to the HTML renderer (/discover without JS), where Next's Link can't run. */
  plainLink?: boolean;
  /** Extra lines under the title (Explore: why it was suggested). */
  children?: ReactNode;
  /** A row of controls at the bottom (Explore: + Plan, + Compare, More like this, Not this), above the stretched link. */
  actions?: ReactNode;
}) {
  const A = plainLink ? "a" : Link;
  const { t, tag, href } = i18n;
  const r = t.searchPage.row;
  const hidden = c.grade_state === "hidden";
  const passFail = c.grading_scale?.toLowerCase().includes("pass") && c.avg_grade == null;
  const few = c.students_per_term != null && c.students_per_term < thresholds.minShareN;
  const times = slotTimes(c.slots, t.days);
  const noNumbers = !hidden && [c.rating, c.workload, c.pass_pct, c.avg_grade].every((v) => v == null);
  const title = (i18n.locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? c.code;
  const withheld = hidden ? r.hidden : few ? r.tooFew : undefined;
  return (
    <li className="glass relative flex flex-col gap-3 rounded-lg border p-5 transition-colors hover:border-border-hover hover:bg-glass-hover has-[a:focus-visible]:border-ring has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring">
      <div className="flex flex-wrap items-center gap-2">
        {rank !== undefined && <span className="label-mono tabular-nums">{rank}.</span>}
        <span className="label-mono rounded-md border bg-glass-hover px-1.5 py-0.5">{c.code}</span>
        {c.ects != null ? <Badge variant="neutral">{ects(c.ects, tag)} ECTS</Badge> : <span className="text-caption text-muted-foreground">{t.common.noData}</span>}
        {c.discontinued && <span className="label-mono text-muted-foreground">{t.course.discontinued}</span>}
      </div>
      <A href={href(`/course/${c.code}`)} className="rounded-sm text-lg leading-snug font-semibold tracking-[-0.01em] text-pretty [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-lg hover:underline">
        {title.replace(/ (\S{1,3})$/, " $1") /* a short last word ("1", "II") stays with the word before it */}
      </A>
      {children}
      <p className="text-caption text-muted-foreground">
        {c.offered_periods.length || times.length ? (
          <>
            {c.offered_periods.map((p) => periodLabel(p, t.periods)).join(", ")}
            {times.length > 0 && <span className="ml-1.5 text-foreground">{times.join(" · ")}</span>}
          </>
        ) : (
          r.notPublished
        )}
      </p>
      <div className="mt-auto grid gap-x-6 gap-y-3 border-t pt-3 sm:grid-cols-2">
        {noNumbers ? (
          <p className="text-caption text-muted-foreground sm:col-span-2">{r.none}</p>
        ) : (
          <>
            <Group n={hidden || few || (c.avg_grade == null && c.pass_pct == null) ? null : c.students_per_term} unit={r.studentsFull} i18n={i18n} smallBelow={thresholds.smallSample}>
              <Item label={r.avgGrade} value={hidden || passFail || few ? null : fixed(c.avg_grade, 1, tag)} missing={hidden ? r.hidden : passFail ? r.passFailShort : few ? r.tooFew : t.common.noData} />
              <Item label={r.passRate} value={hidden || few ? null : fixed(c.pass_pct, 0, tag)} unit="%" missing={withheld ?? t.common.noData} />
            </Group>
            <Group n={c.rating == null && c.workload == null ? null : c.votes} unit={r.responsesFull} i18n={i18n} smallBelow={thresholds.smallSample}>
              <Item label={r.rating} value={fixed(c.rating, 1, tag)} unit="/5" missing={t.common.noData} />
              <Item label={r.workload} value={fixed(c.workload, 1, tag)} unit="/5" missing={t.common.noData} />
            </Group>
          </>
        )}
      </div>
      {actions}
    </li>
  );
}

function Item({ label, value, unit, missing }: { label: string; value: string | null; unit?: string; missing: string }) {
  return (
    <div className="min-w-0">
      <dt className="label-mono text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">
        {value === null ? (
          <span className="text-caption font-normal text-muted-foreground">{missing}</span>
        ) : (
          <>
            <span className="text-lg font-semibold">{value}</span>
            {unit && <span className="text-caption text-muted-foreground">{unit}</span>}
          </>
        )}
      </dd>
    </div>
  );
}

/** Two numbers and the sample size they share (`n` null: both are missing or withheld, so none is shown). */
function Group({ n, unit, i18n, smallBelow, children }: { n: number | null; unit: string; i18n: I18n; smallBelow: number; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dl className="grid grid-cols-2 gap-3">{children}</dl>
      {n !== null && (
        <p className="label-mono mt-2 flex flex-wrap items-center gap-x-2 text-muted-foreground tabular-nums">
          <span>
            <span className="normal-case">n = </span>
            {n.toLocaleString(i18n.tag)} {unit}
          </span>
          {n < smallBelow && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-1.5 rounded-full bg-warning" />
              <span>{i18n.t.sample.smallShort}</span>
            </span>
          )}
        </p>
      )}
    </div>
  );
}
