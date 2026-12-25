import { WeekGrid, WeekSlot } from "@/components/week-grid";
import type { Plan } from "@/lib/plan";
import { dayNames, fill, type Locale, type S, termIn } from "@/lib/plan-text";
import type { Info } from "@/lib/plan-view";
import { weekGrid } from "@/lib/plan-week";
import type { Part } from "./part-colours";

/** The small week in a semester: which course sits where, in the colour of its part. Two in one place: how many, as a problem. */
export function SemesterWeek({ plan, info, group, partOf, s, locale }: { plan: Plan; info: Info; group: string[]; partOf: (code: string) => Part; s: S; locale: Locale }) {
  const week = weekGrid(plan, info, group);
  return (
    <WeekGrid
      days={dayNames(locale)}
      evening={week.halves.length > 2}
      caption={<span className="sr-only">{fill(s.weekOf, { term: termIn(week.main, locale) })}</span>}
      // Below 360 px the gaps are half as wide: a number of 40 px has to fit in its place at 320 px
      className="max-[22.5rem]:-mx-0.5 max-[22.5rem]:w-[calc(100%+0.25rem)] max-[22.5rem]:border-spacing-0.5 [&_caption]:p-0"
      slot={(day, half) => {
        const codes = week.cells.get(`${day}-${half}`) ?? [];
        if (!codes.length) return <WeekSlot kind="free" className="max-lg:min-h-11" />;
        if (codes.length > 1)
          return (
            <WeekSlot kind="clash" className="max-lg:min-h-11">
              <span aria-hidden>{codes.length}</span>
              <span className="sr-only">{codes.join(", ")}</span>
            </WeekSlot>
          );
        const part = partOf(codes[0]);
        return (
          <WeekSlot kind={part === undefined ? "planned" : part && part !== "thesis" ? part : "other"} className="max-lg:min-h-11">
            {codes[0]}
          </WeekSlot>
        );
      }}
    />
  );
}
