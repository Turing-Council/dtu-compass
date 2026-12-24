import type { ComponentProps, CSSProperties, ReactNode } from "react";
import { RevealOnce } from "@/components/reveal-once";
import { Signal } from "@/components/signal";
import { alternatives, HALVES, slotCell } from "@/lib/format";
import type { I18n } from "@/lib/i18n";

const SLOT = {
  free: "bg-muted",
  // A course of the plan, by its part of the degree
  programme: "border-b-[3px] border-cat-programme bg-muted",
  foundation: "border-b-[3px] border-cat-foundation bg-muted",
  elective: "border-b-[3px] border-cat-elective bg-muted",
  planned: "border-b-[3px] border-input bg-muted",
  /** The course this page is about */
  course: "bg-inverse text-inverse-foreground",
  clash: "border-[1.5px] border-bad bg-bad-surface text-bad-text",
  /** Where a course would go */
  add: "border-[1.5px] border-dashed border-input",
  /** Picked in a filter */
  chosen: "bg-inverse text-inverse-foreground",
};
export type SlotKind = keyof typeof SLOT;

/** Joined, not merged: this grid is also in the browser (/search), and the class merger is 27 KB (PERF-03). */
const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" ");
const slotClass = (kind: SlotKind) => join("flex h-9 w-full min-w-0 items-center justify-center gap-1 rounded-sm px-0.5 text-tiny font-semibold tabular-nums", SLOT[kind]);

function SlotContent({ kind, children }: { kind: SlotKind; children?: ReactNode }) {
  return (
    <>
      {kind === "clash" && <Signal kind="problem" size="sm" />}
      {children}
    </>
  );
}

/** One place in the week. What it says is `children`: a course code, or how many courses clash. */
export function WeekSlot({ kind, children, className, ...props }: { kind: SlotKind } & ComponentProps<"div">) {
  return (
    <div {...props} className={join(slotClass(kind), className)}>
      <SlotContent kind={kind}>{children}</SlotContent>
    </div>
  );
}

/** The same place as a button: to pick a time or open what is there. Give it a name with the day, the time and the text it shows. */
export function WeekSlotButton({ kind, children, className, ...props }: { kind: SlotKind; "aria-label": string } & ComponentProps<"button">) {
  return (
    <button type="button" {...props} className={join(slotClass(kind), "hover:outline hover:outline-input pointer-coarse:h-11", className)}>
      <SlotContent kind={kind}>{children}</SlotContent>
    </button>
  );
}

/**
 * The week of DTU's timetable: Monday to Friday, morning and afternoon, and the evening only when it is used. `slot`
 * draws each place, with WeekSlot or WeekSlotButton. A real table, so a screen reader says the day and the time.
 */
export function WeekGrid({ days, caption, evening, slot, className }: { days: readonly string[]; caption?: ReactNode; evening?: boolean; slot: (day: number, half: number) => ReactNode; className?: string }) {
  return (
    <table className={join("w-full table-fixed border-separate border-spacing-1", className)}>
      {caption && <caption className="px-1 pb-1 text-left text-small font-semibold">{caption}</caption>}
      <thead>
        <tr className="text-tiny text-muted-foreground">
          <td className="w-10" />
          {days.map((d) => (
            <th key={d} scope="col" className="font-normal">
              {d}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {(evening ? [0, 1, 2] : [0, 1]).map((half) => (
          <tr key={half}>
            <th scope="row" className="text-left text-tiny font-normal whitespace-nowrap text-muted-foreground tabular-nums">
              {half === 2 ? "18–22" : HALVES[half]}
            </th>
            {days.map((d, day) => (
              <td key={d} className="p-0">
                {slot(day, half)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The weeks of one course (CRS-02): one grid per season, and one per alternative when a course has several schedules to
 * choose from ("Option 1 of 2", #96). A taken place says its slot code. Codes outside the weekly grid are not drawn.
 */
export function CourseWeeks({
  slots,
  groups,
  className,
  i18n,
  revealKey,
}: {
  slots: string[];
  groups?: string[][];
  className?: string;
  i18n: I18n;
  /** T5: below the fold, the taken places wipe in from the left once when the grid scrolls in (keyed, never again). */
  revealKey?: string;
}) {
  const { days, periods } = i18n.t;
  const SEASONS = { E: periods.autumn, F: periods.spring } as const;
  const weeks = (["E", "F"] as const)
    .filter((s) => slots.some((c) => slotCell(c)?.season === s))
    .flatMap((season) => {
      const alts = alternatives(slots, groups, season, false);
      return alts.map((alt, n) => ({ season, alt, caption: alts.length > 1 ? `${SEASONS[season]} · ${i18n.t.course.option(n + 1, alts.length)}` : SEASONS[season] }));
    });
  if (weeks.length === 0) return null;
  let taken = 0; // order of the taken places, for the wipe
  const grids = weeks.map(({ season, alt, caption }) => {
    const mine = alt.map(slotCell).filter((c) => c !== null);
    return (
      <WeekGrid
        key={`${season}-${alt.join()}`}
        days={days}
        caption={caption}
        evening={mine.some((c) => c.half === 2)}
        className="max-w-[21.5rem]"
        slot={(day, half) => {
          const hit = mine.find((c) => c.day === day && c.half === half);
          return hit ? (
            <WeekSlot
              kind="course"
              style={{ "--i": Math.min(taken++, 8) } as CSSProperties}
              className="in-data-[wipe=in]:animate-[week-wipe_220ms_var(--ease-out)_both] in-data-[wipe=in]:[animation-delay:calc(var(--i)*25ms)] in-data-[wipe=pending]:[clip-path:inset(0_100%_0_0)]"
            >
              {`${season}${hit.block}`}
            </WeekSlot>
          ) : (
            <WeekSlot kind="free" />
          );
        }}
      />
    );
  });
  const cls = join("flex flex-wrap gap-6", className);
  return revealKey ? (
    <RevealOnce k={revealKey} attr="data-wipe" className={cls}>
      {grids}
    </RevealOnce>
  ) : (
    <div className={cls}>{grids}</div>
  );
}
