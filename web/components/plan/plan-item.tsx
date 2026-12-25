import { ArrowRight, BookOpen, Check, Clock, Info, Plus, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { keepTimes } from "@/components/keep-times";
import { Signal } from "@/components/signal";
import type { ItemNote, NoteKind } from "@/lib/plan-notes";
import { cn } from "@/lib/utils";
import type { Part } from "./part-colours";
import { IN_TEXT, PartMark } from "./part-mark";

const icon = (Icon: typeof Check, look: string) => <Icon aria-hidden strokeWidth={1.75} className={`size-4 ${look}`} />;
const NOTE: Record<NoteKind, [mark: ReactNode, words: string]> = {
  problem: [<Signal key="i" kind="problem" size="sm" />, "text-foreground"],
  warning: [<Signal key="i" kind="warning" size="sm" />, "text-foreground"],
  tip: [icon(Info, "text-good-text"), "text-good-text"],
  passed: [icon(Check, "text-good-text"), "text-good-text"],
  failed: [icon(X, ""), "text-muted-foreground"],
  now: [icon(BookOpen, ""), "text-muted-foreground"],
  on: [icon(ArrowRight, ""), "text-muted-foreground"],
  noTime: [icon(Clock, ""), "text-muted-foreground"],
};

const LOOK = {
  plain: "",
  /** Added by the assistant or a template, not the student's own yet */
  suggested: "border-input border-dashed",
  /** Under the pointer while it is moved */
  moving: "border-input shadow-high",
  /** The place it was taken from: nothing to read or press there, the one under the pointer is the course */
  left: "opacity-50",
};

/**
 * One course (or the thesis) in a semester: code, ECTS and part of the degree, its name, and the notes that matter. The
 * square before the code has the colour of its part. `menu` is the button with the dots; a plan that can only be looked at has none.
 * `keep`: "Add this suggestion" (with `look="suggested"`). It is a list item: put it in a `<ul>`.
 */
export function PlanItem({
  code,
  detail,
  title,
  part,
  notes = [],
  menu,
  keep,
  look = "plain",
  className,
  ...props
}: {
  code: string;
  /** "10 ECTS · Programme" */
  detail: ReactNode;
  title: ReactNode;
  part?: Part;
  notes?: ItemNote[];
  menu?: ReactNode;
  keep?: { label: string; onKeep: () => void };
  look?: keyof typeof LOOK;
} & Omit<ComponentProps<"li">, "title" | "part">) {
  return (
    <li {...props} {...(look === "left" ? { "aria-hidden": true, inert: true } : {})} className={cn("flex items-start gap-2 rounded-md border bg-card p-3 text-body", LOOK[look], className)}>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-detail font-semibold tabular-nums">
            <PartMark part={part} className={IN_TEXT} />
            {code}
          </span>
          <span className="text-small text-muted-foreground tabular-nums">{detail}</span>
        </p>
        <p className="line-clamp-2 [overflow-wrap:anywhere]">{title}</p>
        {notes.map((n) => (
          <p key={n.kind} className={`flex items-start gap-1.5 pt-1 text-tiny font-semibold ${NOTE[n.kind][1]}`}>
            <span className="flex h-4 shrink-0 items-center">{NOTE[n.kind][0]}</span>
            <span>{keepTimes(n.text)}</span>
          </p>
        ))}
        {keep && (
          <button type="button" onClick={keep.onKeep} className="hit-pad min-h-6 mt-1 flex w-fit items-center gap-1 rounded-xs text-left text-detail font-semibold text-link underline-offset-4 hover:underline">
            <Plus aria-hidden strokeWidth={1.75} className="size-4" />
            {keep.label}
          </button>
        )}
      </div>
      {menu}
    </li>
  );
}
