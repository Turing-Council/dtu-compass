import { basedOn } from "@/components/course-card";
import { WorkloadTag } from "@/components/workload-tag";
import type { CourseHit } from "@/lib/api/client";
import { fixed, percent } from "@/lib/format";
import { gradeView } from "@/lib/grades";
import type { PartLabels } from "@/lib/i18n";
import { level, type MetricLimits } from "@/lib/levels";

/** The right side of a row in "Add courses": the average grade (or pass rate) over the workload. Drawn on the server. */
export function PickNumbers({ c, limits, minStudents, labels }: { c: CourseHit; limits: readonly MetricLimits[]; minStudents: number; labels: PartLabels }) {
  const view = gradeView({ state: c.grade_state, students: c.grade_students, avg_grade: c.avg_grade, pass_pct: c.pass_pct }, minStudents);
  const number = view === "shown" ? fixed(c.avg_grade, 1, labels.tag) : view === "pass_fail" ? percent(c.pass_pct, labels.tag) : null;
  const few = level(limits, "workload", c.workload, c.votes) === "small_sample";
  const tag = (long: boolean) => <WorkloadTag value={c.workload} answers={c.votes} limits={limits} labels={labels} long={long} look="flat" />;
  return (
    <span className="flex flex-col items-end gap-1 text-right">
      {number ? (
        <span title={basedOn(c.grade_students, labels.chart.students, labels)} className="whitespace-nowrap tabular-nums">
          <span className="text-course">{number}</span>{" "}
          <span className={`text-small text-muted-foreground ${view === "shown" ? "max-lg:sr-only" : ""}`}>{view === "shown" ? labels.average : labels.pass}</span>
        </span>
      ) : (
        <span className="text-small text-muted-foreground">{view === "few" ? labels.fewShort : view === "hidden" ? labels.hiddenShort : labels.new}</span>
      )}
      {c.workload != null && (
        <span title={basedOn(c.votes, labels.answers, labels)}>
          <span className="max-lg:hidden">{tag(true)}</span>
          <span className={few ? "hidden" : "lg:hidden"}>
            <span className="sr-only">{labels.metrics.workload}: </span>
            {tag(false)}
          </span>
        </span>
      )}
    </span>
  );
}
