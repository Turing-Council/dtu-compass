"use client";

import { ArrowLeftRightIcon, ArrowUpRightIcon, BookmarkIcon, EllipsisIcon, CheckIcon, FlagIcon, PlusIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react";
import { useRef } from "react";
import { activePlan, itemIn, useMyPlans } from "@/components/plan/use-my-plan";
import { clearToast, toast } from "@/components/toast";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import { toggleCompared, useCompared } from "@/components/use-compared";
import { useLater } from "@/components/use-later";
import { useSaved } from "@/components/use-saved";
import { addCompare, setCompareHere } from "@/lib/compare";
import { fill } from "@/lib/format";
import { setSavedHere } from "@/lib/saved";
import { DOTS } from "./course-menu";
import type { CourseMenuStrings } from "./course-menu-strings";

export type CourseMenuProps = {
  code: string;
  title: string;
  /** When DTU gives the course: the terms to choose from in "Add to plan". */
  periods: string[];
  /** No longer offered: it can not be added to a plan. */
  gone: boolean;
  /** The course on kurser.dtu.dk. */
  official?: string | null;
  s: CourseMenuStrings;
  tag: string;
  /** "/da" or "". */
  base: string;
  /** On /search: what changes the list there. Elsewhere "More like this" and "Compare" are links. */
  list?: {
    /** Puts the course on the list, or starts one with it. */
    like: () => void;
    /** Only in a list made from courses: "Not this", and its Undo. `then` runs when the course is gone. */
    hide?: (then: () => void) => void;
    show?: () => void;
  };
  /** The page has the compare bar: "Compare" puts the course in it or takes it out. Elsewhere it is a link to /compare. */
  bar?: boolean;
  /** On /saved: takes the course out of the list, with Undo. */
  onRemove?: () => void;
};

const icon = { "aria-hidden": true, strokeWidth: 1.75 } as const;

const loadAdd = () => import("./plan/add-to-plan");
const loadReport = () => import("./course/report-window");

/** Everything you can do with a course, on its card. Needs a `<Toaster>` on the page. */
export default function CourseMenuBody({ code, title, periods, gone, official, s, tag, base, list, bar, onRemove }: CourseMenuProps) {
  const saved = useSaved().includes(code);
  const tray = useCompared();
  const { codes, full } = addCompare(tray, code);
  const inBar = !!bar && tray.includes(code);
  const inPlan = !!itemIn(activePlan(useMyPlans()), code);
  const button = useRef<HTMLButtonElement>(null);
  const add = useLater(loadAdd);
  const report = useLater(loadReport);
  const open = (part: { setOpen: (open: boolean) => void }) => {
    clearToast(); // so that the last message does not lie on what opens
    part.setOpen(true);
  };
  const problem = (text: string) => toast({ kind: "problem", text });

  const hide = list?.hide;
  return (
    <>
      <Menu
        title={title}
        closeLabel={s.close}
        align="end"
        defaultOpen
        trigger={
          <button ref={button} type="button" data-card-menu={code} aria-label={fill(s.open, { code })} className={DOTS}>
            <EllipsisIcon {...icon} className="size-5" />
          </button>
        }
      >
        {inPlan ? (
          <MenuItem icon={<CheckIcon {...icon} />} label={s.add.in} onSelect={() => open(add)} />
        ) : (
          !gone && <MenuItem icon={<PlusIcon {...icon} />} label={s.plan} onSelect={() => open(add)} />
        )}
        {bar ? (
          <MenuItem icon={<ArrowLeftRightIcon {...icon} />} label={inBar ? s.inCompare : s.compare} selected={inBar || undefined} onSelect={() => void toggleCompared(code, s)} />
        ) : (
          <MenuItem icon={<ArrowLeftRightIcon {...icon} />} label={s.compare} detail={full ? s.tooMany : undefined} disabled={full} href={`${base}/compare?c=${codes.join(",")}`} onSelect={() => void setCompareHere(codes)} />
        )}
        <MenuItem icon={<BookmarkIcon {...icon} fill={saved ? "currentColor" : "none"} />} label={saved ? s.unsave : s.save} onSelect={onRemove ?? (() => !setSavedHere(code, !saved) && problem(s.saveError))} />
        <MenuItem icon={<ThumbsUpIcon {...icon} />} label={s.like} {...(list ? { onSelect: list.like } : { href: `${base}/search?like=${code}` })} />
        {hide && <MenuItem icon={<ThumbsDownIcon {...icon} />} label={s.not} onSelect={() => hide(() => toast({ kind: "done", text: fill(s.hidden, { code }), action: { label: s.undo, onClick: () => list?.show?.() } }))} />}
        <MenuDivider />
        {official && <MenuItem icon={<ArrowUpRightIcon {...icon} />} label={<>{s.official}<span className="sr-only"> ({s.newTab})</span></>} href={official} newTab />}
        <MenuItem icon={<FlagIcon {...icon} />} label={s.report} onSelect={() => open(report)} />
      </Menu>
      {add.Part && <add.Part open={add.open} onOpenChange={add.setOpen} button={button} course={{ code, periods }} s={s.add} tag={tag} prefix={base} />}
      {report.Part && <report.Part open={report.open} onOpenChange={report.setOpen} button={button} code={code} name={title} s={s.reportWindow} tag={tag} />}
      {add.problem || report.problem}
    </>
  );
}
