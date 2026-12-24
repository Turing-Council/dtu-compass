"use client";

import { ArrowLeftRightIcon, ArrowUpRightIcon, BookmarkIcon, CheckIcon, FlagIcon, PlusIcon, ThumbsUpIcon, type LucideIcon } from "lucide-react";
import { type RefObject, useRef } from "react";
import { Window } from "@/components/ui/dialog";
import { MenuDivider, ROW, rowLook } from "@/components/ui/menu";
import { moveFocus } from "@/lib/arrow-keys";
import type { CourseForActions } from "./course-actions";

export type MoreStrings = { button: string; close: string; add: string; in: string; compare: string; compared: string; save: string; saved: string; like: string; official: string; newTab: string; report: string };

/** Everything you can do with the course, on a phone: the list behind "…". */
export default function MoreSheet({
  open,
  onOpenChange,
  button,
  course,
  s,
  prefix,
  saved,
  chosen,
  inPlan,
  onSave,
  onCompare,
  onAdd,
  onReport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  button: RefObject<HTMLButtonElement | null>;
  course: CourseForActions;
  s: MoreStrings;
  prefix: string;
  saved: boolean;
  chosen: boolean;
  inPlan: boolean;
  onSave: () => void;
  onCompare: () => void;
  onAdd: () => void;
  onReport: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const first = () => list.current?.querySelector<HTMLElement>("[role=menuitem]") ?? true;
  const look = `${ROW} ${rowLook({})} min-h-12`;
  const row = (Icon: LucideIcon, text: string, act: () => void, filled?: boolean) => (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      onClick={() => {
        onOpenChange(false);
        act();
      }}
      className={look}
    >
      <Icon aria-hidden strokeWidth={1.75} className="size-5 shrink-0" fill={filled ? "currentColor" : "none"} />
      {text}
    </button>
  );
  return (
    <Window kind="sheet" open={open} onOpenChange={onOpenChange} title={course.name} closeLabel={s.close} initialFocus={first} finalFocus={button} contentClassName="gap-0 px-2 lg:px-2">
      <div ref={list} role="menu" aria-label={course.name} onKeyDown={(e) => moveFocus(e, "[role^=menuitem]")}>
        {(!course.gone || inPlan) && row(inPlan ? CheckIcon : PlusIcon, inPlan ? s.in : s.add, onAdd)}
        {row(chosen ? CheckIcon : ArrowLeftRightIcon, chosen ? s.compared : s.compare, onCompare)}
        {row(BookmarkIcon, saved ? s.saved : s.save, onSave, saved)}
        <a role="menuitem" tabIndex={-1} href={`${prefix}/search?like=${course.code}`} className={look}>
          <ThumbsUpIcon aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />
          {s.like}
        </a>
        <MenuDivider />
        <a role="menuitem" tabIndex={-1} href={course.officialUrl} target="_blank" rel="noopener" onClick={() => onOpenChange(false)} className={look}>
          <ArrowUpRightIcon aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />
          <span>
            {s.official}
            <span className="sr-only"> ({s.newTab})</span>
          </span>
        </a>
        {row(FlagIcon, s.report, onReport)}
      </div>
    </Window>
  );
}
