import { keepTimes } from "@/components/keep-times";
import { WeekMini } from "@/components/week-mini";
import { type CourseTimes, weekCells, type WhenLabels, whenParts } from "@/lib/format";
import { cn } from "@/lib/utils";

/** When a course runs, as a tag: a tiny week and the words, "Spring, Tue 13–17". */
export function WhenTag({ course, labels, className }: { course: CourseTimes; labels: WhenLabels; className?: string }) {
  const { periods, time } = whenParts(course, labels, true);
  const short = course.offered_periods.length > 0 && !course.offered_periods.some((p) => p === "autumn" || p === "spring");
  return (
    <span className={cn("inline-flex min-h-6.5 w-fit items-center gap-1.5 rounded-sm border border-border-strong px-2 py-[3px] text-small text-muted-foreground tabular-nums", className)}>
      <WeekMini cells={weekCells(course)} fullDays={short} />
      <span>{keepTimes(time ? `${periods}, ${time}` : periods)}</span>
    </span>
  );
}
