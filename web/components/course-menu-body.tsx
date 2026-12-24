"use client";

import { ArrowLeftRightIcon, ArrowUpRightIcon, BookmarkIcon, EllipsisIcon, FlagIcon, PlusIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react";
import { toast } from "@/components/toast";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import { toggleCompared, useCompared } from "@/components/use-compared";
import { useSaved } from "@/components/use-saved";
import { addCompare, setCompareHere } from "@/lib/compare";
import { fill } from "@/lib/format";
import type { Dict, Locale } from "@/lib/i18n";
import { addCourse, current, loadStore, nextOfferedTerm, saveStore, undo } from "@/lib/plan";
import { termName } from "@/lib/plan-text";
import { setSavedHere } from "@/lib/saved";
import { DOTS } from "./course-menu";

/** The menu's words, with the two a press on "Compare" may answer with. */
export type CourseMenuStrings = Dict["courseMenu"] & Pick<Dict["compareBar"], "tooMany" | "notKept">;

export type CourseMenuProps = {
  code: string;
  title: string;
  /** When DTU gives the course: the term it goes to in the plan. */
  periods: string[];
  /** The course on kurser.dtu.dk. */
  official: string;
  s: CourseMenuStrings;
  closeLabel: string;
  locale: Locale;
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
};

const icon = { "aria-hidden": true, strokeWidth: 1.75 } as const;

/** Everything you can do with a course, on its card. Needs a `<Toaster>` on the page. */
export default function CourseMenuBody({ code, title, periods, official, s, closeLabel, locale, base, list }: CourseMenuProps) {
  const saved = useSaved().includes(code);
  const tray = useCompared();
  const { codes, full } = addCompare(tray, code);
  const inBar = !!list && tray.includes(code);
  const page = `${base}/course/${code}`;
  const problem = (text: string) => toast({ kind: "problem", text });

  function plan() {
    const { store, newer } = loadStore(localStorage);
    if (newer) return problem(s.newerPlans);
    const active = store.plans.find((p) => p.id === store.active) ?? null;
    const name = (active && current(active).title) || s.myPlan;
    if (active && current(active).items.some((i) => i.code === code)) return toast({ kind: "done", text: fill(s.alreadyPlanned, { code, plan: name }) });
    const term = nextOfferedTerm(periods, new Date());
    const when = termName(term, locale);
    const res = addCourse(store, active?.id ?? null, code, term, `+ ${code} · ${when}`, { id: crypto.randomUUID(), title: s.myPlan, label: s.created }, Date.now());
    if (!res) return problem(s.tooManyPlans);
    if (!saveStore(localStorage, res.store)) return problem(s.saveError);
    toast({
      kind: "done",
      text: fill(s.planned, { code, plan: name, term: when }),
      action: {
        label: s.undo,
        onClick: () => {
          // As the plan is now: a step back in it, and only while adding this course is still the last step.
          const { store: later, newer: no } = loadStore(localStorage);
          if (no) return;
          const plans = later.plans.map((p) => (p.id === res.planId && current(p).items.some((i) => i.code === code) && !(active && current(active).items.some((i) => i.code === code)) ? undo(p) : p));
          saveStore(localStorage, { ...later, plans });
        },
      },
    });
  }

  /** Into the bar at the bottom of the list. */
  const toBar = () => void toggleCompared(code, s); // the row is off once the course is in, so this only puts it in

  const hide = list?.hide;
  return (
    <Menu
      title={title}
      closeLabel={closeLabel}
      align="end"
      defaultOpen
      trigger={
        <button type="button" data-card-menu={code} aria-label={fill(s.open, { code })} className={DOTS}>
          <EllipsisIcon {...icon} className="size-5" />
        </button>
      }
    >
      <MenuItem icon={<PlusIcon {...icon} />} label={s.plan} onSelect={plan} />
      {list ? (
        <MenuItem icon={<ArrowLeftRightIcon {...icon} />} label={inBar ? s.inCompare : s.compare} disabled={inBar} onSelect={toBar} />
      ) : (
        <MenuItem icon={<ArrowLeftRightIcon {...icon} />} label={s.compare} detail={full ? s.tooMany : undefined} disabled={full} href={`${base}/compare?c=${codes.join(",")}`} onSelect={() => void setCompareHere(codes)} />
      )}
      <MenuItem icon={<BookmarkIcon {...icon} fill={saved ? "currentColor" : "none"} />} label={saved ? s.unsave : s.save} onSelect={() => !setSavedHere(code, !saved) && problem(s.saveError)} />
      <MenuItem icon={<ThumbsUpIcon {...icon} />} label={s.like} {...(list ? { onSelect: list.like } : { href: `${base}/search?like=${code}` })} />
      {hide && <MenuItem icon={<ThumbsDownIcon {...icon} />} label={s.not} onSelect={() => hide(() => toast({ kind: "done", text: fill(s.hidden, { code }), action: { label: s.undo, onClick: () => list?.show?.() } }))} />}
      <MenuDivider />
      <MenuItem icon={<ArrowUpRightIcon {...icon} />} label={<>{s.official}<span className="sr-only"> ({s.newTab})</span></>} href={official} newTab />
      <MenuItem icon={<FlagIcon {...icon} />} label={s.report} href={`${page}#sources`} />
    </Menu>
  );
}
