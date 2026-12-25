import type { ComponentProps, ReactNode } from "react";
import { PartMark } from "@/components/plan/part-mark";
import { Signal } from "@/components/signal";
import { HALVES } from "@/lib/format";

const SLOT = {
  free: "bg-muted",
  // A course of the plan, by its part of the degree
  programme: "bg-muted",
  foundation: "bg-muted",
  elective: "bg-muted",
  /** Its part is not known yet, or it counts in none */
  other: "bg-muted",
  /** The plan has no parts */
  planned: "bg-muted",
  /** The course this page is about */
  course: "bg-inverse text-inverse-foreground",
  clash: "border-[1.5px] border-bad bg-bad-surface text-bad-text",
  /** Where a course would go */
  add: "border-[1.5px] border-dashed border-input",
  /** Picked in a filter */
  chosen: "bg-inverse text-inverse-foreground",
};
export type SlotKind = keyof typeof SLOT;
const PART = { programme: "programme", foundation: "foundation", elective: "elective", other: null } as const;

/** Joined, not merged: this grid is also in the browser (/search), and the class merger is 27 KB (PERF-03). */
const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(" ");
// The square of a part stands before the number, and under it where the place is too narrow for both.
const slotClass = (kind: SlotKind) => join("flex h-full min-h-9 w-full min-w-0 flex-wrap-reverse content-center items-center justify-center gap-x-1 gap-y-0.5 rounded-sm px-0.5 py-1 text-tiny font-semibold tabular-nums", SLOT[kind]);

function SlotContent({ kind, children }: { kind: SlotKind; children?: ReactNode }) {
  return (
    <>
      {kind === "clash" && <Signal kind="problem" size="sm" />}
      {kind in PART && <PartMark part={PART[kind as keyof typeof PART]} className="size-2" />}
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
    <button type="button" {...props} className={join(slotClass(kind), "hover:outline hover:outline-input pointer-coarse:min-h-11", className)}>
      <SlotContent kind={kind}>{children}</SlotContent>
    </button>
  );
}

/**
 * The week of DTU's timetable: Monday to Friday, morning and afternoon, and the evening only when it is used. `slot`
 * draws each place, with WeekSlot or WeekSlotButton. A real table, so a screen reader says the day and the time.
 * The gap around the outer places hangs over on both sides: they end where the text around the week ends.
 */
export function WeekGrid({ days, caption, evening, slot, className }: { days: readonly string[]; caption?: ReactNode; evening?: boolean; slot: (day: number, half: number) => ReactNode; className?: string }) {
  return (
    <table className={join("-mx-1 w-[calc(100%+0.5rem)] table-fixed border-separate border-spacing-1", className)}>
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
              <td key={d} className="h-px p-0">
                {slot(day, half)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
