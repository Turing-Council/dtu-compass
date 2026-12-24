import type { ReactNode } from "react";
import { InfoPopover } from "@/components/info-popover";
import { MetricTile } from "@/components/metric-tile";
import { CourseWeeks } from "@/components/week-grid";
import { type Course, getLimits } from "@/lib/api/client";
import { alternatives, periodLabel, slotTimes } from "@/lib/format";
import { gradeTotal, gradeView, sumGrades } from "@/lib/grades";
import type { I18n } from "@/lib/i18n";
import type { Thresholds } from "@/lib/thresholds";

// The course page's metric row and week, in their own module so the home page can show them without importing the
// course page and, with it, its client islands (PERF-03).

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed px-4 py-6 text-caption font-normal text-muted-foreground">{children}</p>;
}

/** `idPrefix` keeps the info popovers' ids unique when several are on one page (/compare); `className` replaces the default grid. */
export async function AtAGlance({ c, i18n, thresholds, idPrefix = "", className }: { c: Course; i18n: I18n; thresholds: Thresholds; idPrefix?: string; className?: string }) {
  const { t, parts } = i18n;
  const c18 = t.course;
  const g = c.stats?.grade;
  const ev = c.stats?.evaluations;
  if ((!g || g.state === "no_data") && ev?.rating.average == null && ev?.workload.average == null) {
    return <Empty>{c18.emptyAll}</Empty>;
  }
  const limits = await getLimits();
  const history = c.stats?.history ?? [];
  const inherited = [...new Set(history.flatMap((h) => (h.inherited_from_code && h.grade_state === "ok" ? [h.inherited_from_code] : [])))];
  const note = inherited.length ? c18.includesTerms(inherited.join(", ")) : undefined;
  const view = g ? gradeView(g, thresholds.minShareN) : "none";
  const counts = sumGrades(history.map((h) => h.grade_counts));
  const students = g?.students ?? null;
  const shared = { limits, labels: parts, className: "h-full" };
  const info = (id: string, label: string, explain: string) => (
    <InfoPopover id={`info-${idPrefix}${id}`} label={label} aria={c18.whatMeans(label)}>
      <p>{explain}</p>
    </InfoPopover>
  );
  return (
    <div className={className ?? "grid grid-cols-2 gap-3 lg:grid-cols-4"}>
      <MetricTile {...shared} metric="rating" view={ev?.rating.average != null && (ev.rating.votes ?? 0) < thresholds.minShareN ? "few" : undefined} value={ev?.rating.average ?? null} sample={ev?.rating.votes ?? null} info={info("rating", c18.rating, c18.explainRating)} />
      <MetricTile {...shared} metric="workload" value={ev?.workload.average ?? null} sample={ev?.workload.votes ?? null} info={info("workload", c18.workload, c18.explainWorkload)} />
      <MetricTile {...shared} metric="pass_pct" view={view} value={g?.pass_pct ?? null} sample={students} note={note} info={info("pass", c18.passRate, c18.explainPass)} />
      <MetricTile {...shared} metric="avg_grade" view={view} value={g?.avg_grade ?? null} sample={students} count={counts && gradeTotal(counts)} note={note} info={info("avg", c18.avgGrade, c18.explainAvg)} />
    </div>
  );
}

const PERIOD_ORDER = ["autumn", "jan", "spring", "jun", "jul", "aug"];
const THREE_WEEK = ["jan", "jun", "jul", "aug"];

/** The times of each alternative schedule of a season, joined with "or": "Mon 8–12, Thu 13–17 or Tue 8–12". */
function alternativeTimes(c: Course, season: "E" | "F", t: I18n["t"]): string[] {
  const times = alternatives(c.slots, c.schedule_groups, season, false).map((g) => slotTimes(g, t.days).join(", "));
  return times.length > 1 ? [times.join(` ${t.course.orWord} `)] : times;
}

/** One line per period, so a two-period course says which days belong to which: "Autumn: Mon 8–12, Thu 13–17". */
export function Week({ c, i18n, revealKey }: { c: Course; i18n: I18n; revealKey?: string }) {
  const { t } = i18n;
  const times: Record<string, string[]> = {
    autumn: alternativeTimes(c, "E", t),
    spring: alternativeTimes(c, "F", t),
  };
  const periods = [...new Set([...c.offered_periods, ...Object.keys(times).filter((p) => times[p].length)])].sort(
    (a, b) => PERIOD_ORDER.indexOf(a) - PERIOD_ORDER.indexOf(b),
  );
  const detail = (p: string) =>
    times[p] ? (times[p].length ? times[p].join(", ") : t.course.periodTimesMissing) : THREE_WEEK.includes(p) ? t.course.threeWeek : null;
  return (
    <div className="flex flex-col gap-3">
      {periods.length === 0 ? (
        <p className="text-muted-foreground">{t.course.schedule}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {periods.map((p) => (
            <li key={p}>
              <span className="font-medium">{periodLabel(p, t.periods)}</span>
              {detail(p) && <span className={times[p]?.length ? "font-medium" : "text-muted-foreground"}>: {detail(p)}</span>}
            </li>
          ))}
        </ul>
      )}
      <CourseWeeks slots={c.slots} groups={c.schedule_groups} i18n={i18n} revealKey={revealKey} />
      {c.exam_forms.length > 0 && (
        <p className="text-caption text-muted-foreground">
          {t.course.exam1}: {c.exam_forms.map(i18n.label).join(", ")}
          {c.exam_slot && ` · ${t.course.examSlotLower} ${c.exam_slot}`}
        </p>
      )}
    </div>
  );
}
