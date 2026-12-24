import { ComparedTag } from "@/components/compared-tag";
import { basedOn, whenLine } from "@/components/course-card";
import { GradeBars } from "@/components/grade-distribution";
import { WorkloadTag } from "@/components/workload-tag";
import type { Course } from "@/lib/api/client";
import { fixed, percent } from "@/lib/format";
import { gradeView, sumGrades } from "@/lib/grades";
import type { PartLabels } from "@/lib/i18n";
import type { MetricLimits } from "@/lib/levels";

// What the needle's card says about a course beside its title (NeedleText), drawn on the server: in the page for the
// course at rest, and by a server function for the one under the pointer (app/(home)/actions.tsx).

type Props = { c: Course; limits: readonly MetricLimits[]; minStudents: number; labels: PartLabels };

/** "Autumn · Tue 13–17" */
export const needleWhen = (c: Course, labels: PartLabels): string => whenLine({ offered_periods: c.offered_periods, slots: c.slots, schedule_groups: c.schedule_groups, level: c.levels }, labels, false);

/** How much work, in a word. `long` on a computer. */
export function NeedleWork({ c, limits, labels, long }: Omit<Props, "minStudents"> & { long?: boolean }) {
  const w = c.stats?.evaluations.workload;
  return <WorkloadTag value={w?.average ?? null} answers={w?.votes ?? null} limits={limits} labels={labels} long={long} look="flat" />;
}

/** The grades: bars and the average on a computer; on a phone the average with the workload under it. */
export function NeedleNumbers({ c, limits, minStudents, labels }: Props) {
  const g = c.stats?.grade;
  const view = g ? gradeView(g, minStudents) : "none";
  const counts = sumGrades((c.stats?.history ?? []).map((h) => h.grade_counts));
  const metric = view === "shown" ? "avg_grade" : view === "pass_fail" ? "pass_pct" : null;
  const missing = view === "hidden" ? labels.hidden : view === "few" ? labels.few : labels.noGrades;
  return (
    <>
      {view === "shown" && counts && <GradeBars counts={counts} labels={labels} className="shrink-0 max-lg:hidden" />}
      <div title={metric ? basedOn(g?.students, labels.chart.students, labels) : undefined} className="flex shrink-0 flex-col items-end gap-1 text-right tabular-nums lg:gap-0">
        {metric ? (
          <p className="flex items-center gap-2 whitespace-nowrap">
            <ComparedTag metric={metric} value={g![metric]} sample={g!.students} limits={limits} labels={labels} hideNormal look="flat" />
            <span className="text-number-sm">{metric === "avg_grade" ? fixed(g!.avg_grade, 1, labels.tag) : percent(g!.pass_pct, labels.tag)}</span>
          </p>
        ) : (
          <p className="text-detail text-muted-foreground">{missing}</p>
        )}
        {metric && <p className="text-tiny text-muted-foreground max-lg:sr-only">{metric === "avg_grade" ? labels.average : labels.pass}</p>}
        <span className="lg:hidden">
          <NeedleWork c={c} limits={limits} labels={labels} />
        </span>
      </div>
    </>
  );
}
