import { Signal } from "@/components/signal";
import { type SlotKind, WeekGrid, WeekSlot } from "@/components/week-grid";
import type { weekSoFar } from "@/lib/plan-add";
import { capital, dayNames, ectsText, fill, type Locale, type S } from "@/lib/plan-text";
import { cellTime } from "@/lib/plan-words";
import type { CategoryKind } from "@/lib/programme";

const LOOK: Record<CategoryKind, SlotKind> = { programme: "programme", foundation: "foundation", elective: "elective", thesis: "planned" };

/** The semester as it would be with the ticked courses: its week, how many ECTS it has, and one line about the ticked ones (`says`). */
export function WeekSoFar({ s, locale, week, target, categories = {}, title, says }: { s: S; locale: Locale; week: ReturnType<typeof weekSoFar>; target: number; categories?: Record<string, CategoryKind>; title: string; says: string }) {
  const { at, twice } = week;
  return (
    <div className="flex flex-col gap-2 px-4 lg:flex-row lg:gap-6 lg:px-6">
      {at && (
        <WeekGrid
          className="-ml-1 lg:w-82.5 lg:shrink-0"
          caption={<span className="sr-only">{title}</span>}
          days={dayNames(locale)}
          evening={week.evening}
          slot={(day, half) => {
            const { kind, codes } = at(day, half);
            return (
              <WeekSlot kind={kind === "planned" ? LOOK[categories[codes[0]]] ?? "planned" : kind}>
                {kind === "clash" ? (
                  <>
                    <span aria-hidden>{codes.length}</span>
                    <span className="sr-only">{fill(s.coursesHere, { n: codes.length })}</span>
                  </>
                ) : (
                  codes[0]
                )}
              </WeekSlot>
            );
          }}
        />
      )}
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 lg:flex-1 lg:flex-col lg:flex-nowrap lg:justify-start lg:gap-y-2 lg:pt-1">
        <p className="text-detail whitespace-nowrap text-muted-foreground tabular-nums">
          <span className="font-semibold text-foreground lg:text-number-sm">{ectsText(week.ects, locale)}</span> {fill(s.ofTarget, { n: ectsText(target, locale) })}
        </p>
        <p role="status" className="min-w-0 text-detail">
          {twice ? (
            <span className="flex items-start gap-2">
              <Signal kind="problem" size="sm" className="mt-0.5" />
              <span>
                <strong className="font-semibold">
                  {fill(s.twice, { time: capital(cellTime(twice, locale)) })}
                  <span className="max-lg:sr-only">.</span>
                </strong>
                <span className="max-lg:sr-only"> {s.twiceText}</span>
              </span>
            </span>
          ) : (
            says
          )}
        </p>
      </div>
    </div>
  );
}
