import type { ReactNode } from "react";
import { InfoPopover } from "@/components/info-popover";
import { MetricTile } from "@/components/metric-tile";
import { WeekGrid } from "@/components/week-grid";
import type { Course } from "@/lib/api/client";
import { alternatives, fixed, periodLabel, slotTimes } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import type { Thresholds } from "@/lib/thresholds";

// The course page's metric row and week, in their own module so the home page can show them without importing the
// course page and, with it, its client islands (PERF-03).

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed px-4 py-6 text-caption font-normal text-muted-foreground">{children}</p>;
}

/** `idPrefix` keeps the info popovers' ids unique when several are on one page (/compare); `className` replaces the default grid. */
export function AtAGlance({ c, i18n, thresholds, idPrefix = "", className, hideSample }: { c: Course; i18n: I18n; thresholds: Thresholds; idPrefix?: string; className?: string; hideSample?: boolean }) {
  const { t, tag } = i18n;
  const c18 = t.course;
  const g = c.stats?.grade;
  const ev = c.stats?.evaluations;
  if ((!g || g.state === "no_data") && ev?.rating.average == null && ev?.workload.average == null) {
    return <Empty>{c18.emptyAll}</Empty>;
  }
  const graded = { one: t.units.gradedTotal[0], other: t.units.gradedTotal[1] };
  const hidden = g?.state === "hidden";
  const few = !hidden && g?.students != null && g.students < thresholds.minShareN;
  const inherited = [
    ...new Set((c.stats?.history ?? []).flatMap((h) => (h.inherited_from_code && h.grade_state === "ok" ? [h.inherited_from_code] : []))),
  ];
  const asOld = inherited.length ? <span className="text-muted-foreground">{c18.includesTerms(inherited.join(", "))}</span> : undefined;
  return (
    <div className={className ?? "grid grid-cols-2 gap-3 lg:grid-cols-4"}>
      <Tile id={`${idPrefix}rating`} label={c18.rating} explain={c18.explainRating} i18n={i18n}>
        <MetricTile hideSample={hideSample} className="h-full pr-11" label={c18.rating} value={fixed(ev?.rating.average, 1, tag)} unit="/ 5" sampleSize={ev?.rating.votes ?? null} i18n={i18n} thresholds={thresholds} />
      </Tile>
      <Tile id={`${idPrefix}workload`} label={c18.workload} explain={c18.explainWorkload} i18n={i18n}>
        <MetricTile hideSample={hideSample}
          className="h-full pr-11"
          label={c18.workload}
          value={fixed(ev?.workload.average, 1, tag)}
          unit="/ 5"
          sampleSize={ev?.workload.votes ?? null}
          thresholds={thresholds}
          detail={ev?.workload.average != null ? c18.workloadWords[Math.min(4, Math.max(0, Math.round(ev.workload.average) - 1))] : undefined}
          i18n={i18n}
        />
      </Tile>
      <Tile id={`${idPrefix}pass`} label={c18.passRate} explain={c18.explainPass} i18n={i18n}>
        <MetricTile hideSample={hideSample}
          className="h-full pr-11"
          label={c18.passRate}
          value={hidden || few ? null : fixed(g?.pass_pct, 0, tag)}
          unit="%"
          missing={hidden ? "hidden" : few ? "few" : "none"}
          sampleSize={g?.students ?? null}
          sampleUnit={graded}
          thresholds={thresholds}
          detail={asOld}
          i18n={i18n}
        />
      </Tile>
      <Tile id={`${idPrefix}avg`} label={c18.avgGrade} explain={c18.explainAvg} i18n={i18n}>
        <MetricTile hideSample={hideSample}
          className="h-full pr-11"
          label={c18.avgGrade}
          value={hidden || few || g?.pass_fail_only ? null : fixed(g?.avg_grade, 1, tag)}
          unit="/ 12"
          missing={hidden ? "hidden" : g?.pass_fail_only ? "passfail" : few ? "few" : "none"}
          sampleSize={g?.students ?? null}
          sampleUnit={graded}
          thresholds={thresholds}
          detail={asOld}
          i18n={i18n}
        />
      </Tile>
    </div>
  );
}

function Tile({ id, label, explain, i18n, children }: { id: string; label: string; explain: string; i18n: I18n; children: ReactNode }) {
  return (
    <div className="relative min-w-0">
      {children}
      <div className="absolute top-3 right-3">
        <InfoPopover id={`info-${id}`} label={label} aria={i18n.t.course.whatMeans(label)}>
          <p>{explain}</p>
        </InfoPopover>
      </div>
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
      <WeekGrid slots={c.slots} groups={c.schedule_groups} i18n={i18n} revealKey={revealKey} />
      {c.exam_forms.length > 0 && (
        <p className="text-caption text-muted-foreground">
          {t.course.exam1}: {c.exam_forms.map(i18n.label).join(", ")}
          {c.exam_slot && ` · ${t.course.examSlotLower} ${c.exam_slot}`}
        </p>
      )}
    </div>
  );
}
