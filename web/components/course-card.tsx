import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { CourseHit } from "@/lib/api/client";
import { ects, fixed, periodLabel, slotTimes } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import type { Thresholds } from "@/lib/thresholds";

/**
 * One search result as a glass card: mono code chip and ECTS tag, title (the card's one link, stretched over it),
 * when it runs, then four numbers with a small meter each: average grade, pass rate, rating and workload (in
 * words). Sample sizes are in each value's tooltip, not printed (maintainer decision 2026-12-12; the course page
 * shows them). Same states as CourseRow: withheld, too few, pass/fail and missing numbers say so in words, never 0.
 */
export function CourseCard({
  c,
  i18n,
  thresholds,
  children,
  actions,
}: {
  c: CourseHit;
  i18n: I18n;
  thresholds: Thresholds;
  /** Extra lines under the title (Explore: why it was suggested). */
  children?: ReactNode;
  /** A row of controls at the bottom (Explore: + Plan, + Compare, More like this, Not this), above the stretched link. */
  actions?: ReactNode;
}) {
  const { t, tag, href } = i18n;
  const r = t.searchPage.row;
  const hidden = c.grade_state === "hidden";
  const passFail = c.grading_scale?.toLowerCase().includes("pass") && c.avg_grade == null;
  const few = c.students_per_term != null && c.students_per_term < thresholds.minShareN;
  const times = slotTimes(c.slots, t.days);
  const noNumbers = !hidden && [c.rating, c.workload, c.pass_pct, c.avg_grade].every((v) => v == null);
  const title = (i18n.locale === "da" ? (c.title_da ?? c.title_en) : (c.title_en ?? c.title_da)) ?? c.code;
  const withheld = hidden ? r.hidden : few ? r.tooFew : undefined;
  const sample = (n: number | null | undefined, unit: string) =>
    n == null ? undefined : { text: (n < thresholds.smallSample ? r.basedOnSmall : r.basedOn)(n.toLocaleString(tag), unit), small: n < thresholds.smallSample };
  const grades = sample(c.students_per_term, r.studentsFull);
  const evals = sample(c.votes, r.responsesFull);
  return (
    <li className="glass @container relative flex flex-col gap-3 rounded-lg border p-5 transition-colors hover:border-border-hover hover:bg-glass-hover has-[a:focus-visible]:border-ring has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring">
      <div className="flex flex-wrap items-center gap-2">
        <span className="label-mono rounded-md border bg-glass-hover px-1.5 py-0.5">{c.code}</span>
        {c.ects != null ? <Badge variant="neutral">{ects(c.ects, tag)} ECTS</Badge> : <span className="text-caption text-muted-foreground">{t.common.noData}</span>}
        {c.discontinued && <span className="label-mono text-muted-foreground">{t.course.discontinued}</span>}
      </div>
      {/* No prefetch: the link is stretched over the card, so a hover anywhere on it would render the course page server-side. */}
      <Link prefetch={false} href={href(`/course/${c.code}`)} className="rounded-sm text-lg leading-snug font-semibold tracking-[-0.01em] text-pretty [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-lg hover:underline">
        {title.replace(/ (\S{1,3})$/, " $1") /* a short last word ("1", "II") stays with the word before it */}
      </Link>
      {children}
      <p className="text-caption text-muted-foreground">
        {c.offered_periods.length || times.length ? (
          <>
            {c.offered_periods.map((p) => periodLabel(p, t.periods)).join(", ")}
            {times.length > 0 && <span className="text-foreground">{c.offered_periods.length ? " · " : ""}{times.join(" · ")}</span>}
          </>
        ) : (
          r.notPublished
        )}
      </p>
      {/* The sample size lives in each value's tooltip and screen-reader text, not on the card (the course page shows it). */}
      <dl className="mt-auto grid grid-cols-2 gap-x-6 gap-y-4 border-t pt-4 @lg:grid-cols-4">
        {noNumbers ? (
          <p className="col-span-full text-caption text-muted-foreground">{r.none}</p>
        ) : (
          <>
            <Metric label={r.avgGrade} value={hidden || passFail || few ? null : fixed(c.avg_grade, 1, tag)} missing={hidden ? r.hidden : passFail ? r.passFailShort : few ? r.tooFew : t.common.noData} fill={c.avg_grade == null ? 0 : (c.avg_grade + 3) / 15} sample={grades} />
            <Metric label={r.passRate} value={hidden || few ? null : fixed(c.pass_pct, 0, tag)} unit="%" missing={withheld ?? t.common.noData} fill={(c.pass_pct ?? 0) / 100} sample={grades} />
            <Metric label={r.rating} value={fixed(c.rating, 1, tag)} missing={t.common.noData} fill={(c.rating ?? 0) / 5} steps sample={evals} />
            <Metric label={r.workload} value={c.workload == null ? null : r.workloadShort[Math.min(4, Math.max(0, Math.round(c.workload) - 1))]} missing={t.common.noData} fill={(c.workload ?? 0) / 5} steps warm sample={evals} />
          </>
        )}
      </dl>
      {actions}
    </li>
  );
}

/**
 * One number with a small meter under it: a bar, or five steps for the 1–5 scales (`warm`: the workload ramp).
 * A small sample mutes the value; its tooltip and screen-reader text say how many it is based on (UX-05).
 */
function Metric({ label, value, unit, missing, fill, steps, warm, sample }: { label: string; value: string | null; unit?: string; missing: string; fill: number; steps?: boolean; warm?: boolean; sample?: { text: string; small: boolean } }) {
  const on = warm ? "bg-warning" : "bg-chart-bar";
  return (
    <div className="min-w-0">
      <dt className="label-mono text-muted-foreground">{label}</dt>
      <dd title={value === null ? undefined : sample?.text} className="mt-1 tabular-nums">
        {value === null ? (
          <span className="text-caption font-normal text-muted-foreground">{missing}</span>
        ) : (
          <>
            <span className={`${unit === undefined && warm ? "text-body" : "text-lg"} leading-tight font-semibold ${sample?.small ? "text-muted-foreground" : ""}`}>{value}</span>
            {unit && <span className="text-caption text-muted-foreground">{unit}</span>}
            {sample && <span className="sr-only">. {sample.text}</span>}
            <span aria-hidden className="mt-2 flex h-1 gap-0.5">
              {steps ? (
                [0, 1, 2, 3, 4].map((i) => <span key={i} className={`flex-1 rounded-full ${i < Math.round(fill * 5) ? on : "bg-chart-track"}`} />)
              ) : (
                <span className="flex-1 overflow-hidden rounded-full bg-chart-track">
                  <span className={`block h-full rounded-full ${on}`} style={{ width: `${Math.max(0, Math.min(1, fill)) * 100}%` }} />
                </span>
              )}
            </span>
          </>
        )}
      </dd>
    </div>
  );
}
