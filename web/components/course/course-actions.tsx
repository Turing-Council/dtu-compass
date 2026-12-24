"use client";

import { ArrowLeftRightIcon, BookmarkIcon, CheckIcon, EllipsisIcon, PlusIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { type RefObject, useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { BottomAction } from "@/components/bottom-action";
import { useTray, writeTray } from "@/components/compare/use-tray";
import type { TrayStrings } from "@/components/compare/compare-tray";
import { useMedia, WIDE } from "@/components/motion/use-media";
import type { AddCourse, AddStrings } from "@/components/plan/add-to-plan";
import { useLater } from "@/components/use-later";
import { clearToast, toast } from "@/components/toast";
import { buttonVariants } from "@/components/ui/button-variants";
import { useSaved } from "@/components/use-saved";
import { addCompare } from "@/lib/compare";
import { fill } from "@/lib/format";
import { setSavedHere } from "@/lib/saved";
import type { MoreStrings } from "./more-sheet";
import type { ReportStrings } from "./report-window";
import { activePlan, itemIn, useMyPlans } from "./use-my-plan";

// What you can do with a course: save it, compare it, add it to your plan. From 1024 px three buttons in the head; below,
// icons in the top bar, a list behind "…", and "Add to plan" at the bottom. What they open is fetched when it is needed.

export type CourseForActions = AddCourse & {
  name: string;
  officialUrl: string;
  /** No longer offered: it cannot be added to a plan. */
  gone: boolean;
};
export type ActionStrings = {
  save: string;
  saved: string;
  saveCode: string;
  saveProblem: string;
  compare: string;
  compared: string;
  compareCode: string;
  compareAdded: string;
  compareFull: string;
  compareProblem: string;
  add: AddStrings;
  more: MoreStrings;
  report: ReportStrings;
  tray: TrayStrings;
};
type Props = { course: CourseForActions; s: ActionStrings; tag: string; prefix: string };

const loadAdd = () => import("@/components/plan/add-to-plan");
const loadMore = () => import("./more-sheet");
const loadReport = () => import("./report-window");
// It has no button: when its file does not come, only the bar is missing.
const CompareTray = dynamic(() => import("@/components/compare/compare-tray").then((m) => m.CompareTray).catch(() => () => null), { ssr: false });

type Press = ReturnType<typeof useLater>["button"];
/** The press takes the last message away, so that it does not lie on what opens. */
const quiet = (button: Press): Press => ({
  ...button,
  onClick: (e) => {
    clearToast();
    button.onClick(e);
  },
});

function useSave(code: string, s: ActionStrings) {
  const saved = useSaved().includes(code);
  const toggle = () => {
    if (!setSavedHere(code, !saved)) toast({ kind: "problem", text: s.saveProblem });
  };
  return { saved, toggle };
}

function useCompare(code: string, s: ActionStrings, prefix: string) {
  const tray = useTray();
  const router = useRouter();
  const chosen = tray.includes(code);
  /** `say`: with a message, where no bar shows what was chosen. */
  const toggle = (say: boolean) => {
    const { codes, full } = chosen ? { codes: tray.filter((c) => c !== code), full: false } : addCompare(tray, code);
    if (full) return toast({ kind: "problem", text: s.compareFull });
    if (!writeTray(codes)) return toast({ kind: "problem", text: s.compareProblem });
    if (say && !chosen) toast({ kind: "done", text: fill(s.compareAdded, { code, n: codes.length }), action: { label: s.compare, onClick: () => router.push(`${prefix}/compare?c=${codes.join(",")}`) } });
  };
  return { tray, chosen, toggle };
}

const icon = { "aria-hidden": true, strokeWidth: 1.75 } as const;

function AddButton({ course, s, tag, prefix, look }: Props & { look: "head" | "bar" }) {
  const inPlan = !!itemIn(activePlan(useMyPlans()), course.code);
  const button = useRef<HTMLButtonElement>(null);
  const add = useLater(loadAdd);
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        {...quiet(add.button)}
        className={`${buttonVariants({ variant: inPlan ? "secondary" : "default", size: look === "bar" ? "lg" : "default" })} aria-expanded:outline-2 aria-expanded:outline-offset-2 aria-expanded:outline-ring`}
      >
        {inPlan ? <CheckIcon {...icon} /> : <PlusIcon {...icon} />}
        {inPlan ? s.add.in : s.add.button}
      </button>
      {add.Part && <add.Part open={add.open} onOpenChange={add.setOpen} button={button} course={course} s={s.add} tag={tag} prefix={prefix} />}
      {add.problem}
    </>
  );
}

/** The buttons in the head of the page, and what takes their place on a phone. */
export function CourseActions(props: Props) {
  const { course, s, tag, prefix } = props;
  const wide = useMedia(WIDE);
  const { saved, toggle: save } = useSave(course.code, s);
  const { tray, chosen, toggle: compare } = useCompare(course.code, s, prefix);
  const other = buttonVariants({ variant: "secondary" });
  return (
    <>
      <div className="flex shrink-0 gap-2.5 max-lg:hidden print:hidden">
        <button type="button" onClick={save} className={other}>
          <BookmarkIcon {...icon} fill={saved ? "currentColor" : "none"} />
          {saved ? s.saved : s.save}
        </button>
        <button type="button" onClick={() => compare(false)} className={other}>
          {chosen ? <CheckIcon {...icon} /> : <ArrowLeftRightIcon {...icon} />}
          {chosen ? s.compared : s.compare}
        </button>
        {!course.gone && <AddButton {...props} look="head" />}
      </div>
      {wide && tray.length > 0 && <CompareTray codes={tray} s={s.tray} prefix={prefix} tag={tag} onRemove={(code) => writeTray(tray.filter((c) => c !== code))} onClear={() => writeTray([])} />}
      <TopBar {...props} />
    </>
  );
}

const never = () => () => {};
const PHONE_ICON = "tactile inline-flex size-11 items-center justify-center rounded-md hover:bg-muted aria-expanded:bg-muted";

/** On a phone: compare, save and "…" in the bar at the top of the page (`#top-bar-actions` in the header). */
function TopBar({ course, s, tag, prefix }: Props) {
  // The place is in the header, which is there before this part wakes up.
  const place = useSyncExternalStore(never, () => document.getElementById("top-bar-actions"), () => null);
  const { saved, toggle: save } = useSave(course.code, s);
  const { chosen, toggle: compare } = useCompare(course.code, s, prefix);
  const inPlan = !!itemIn(activePlan(useMyPlans()), course.code);
  const button = useRef<HTMLButtonElement>(null);
  const more = useLater(loadMore);
  const add = useLater(loadAdd);
  const report = useLater(loadReport);
  if (!place) return null;
  return createPortal(
    <>
      <button type="button" aria-pressed={chosen} aria-label={fill(s.compareCode, { code: course.code })} onClick={() => compare(true)} className={`${PHONE_ICON} aria-pressed:bg-accent aria-pressed:text-primary`}>
        <ArrowLeftRightIcon {...icon} className="size-5" />
      </button>
      <button type="button" aria-pressed={saved} aria-label={fill(s.saveCode, { code: course.code })} onClick={save} className={PHONE_ICON}>
        <BookmarkIcon {...icon} className="size-5" fill={saved ? "currentColor" : "none"} />
      </button>
      <button ref={button} type="button" aria-label={s.more.button} aria-haspopup="menu" {...quiet(more.button)} className={PHONE_ICON}>
        <EllipsisIcon {...icon} className="size-5" />
      </button>
      {more.Part && (
        <more.Part
          open={more.open}
          onOpenChange={more.setOpen}
          button={button}
          course={course}
          s={s.more}
          prefix={prefix}
          saved={saved}
          chosen={chosen}
          inPlan={inPlan}
          onSave={save}
          onCompare={() => compare(true)}
          onAdd={() => add.setOpen(true)}
          onReport={() => report.setOpen(true)}
        />
      )}
      {add.Part && <add.Part open={add.open} onOpenChange={add.setOpen} button={button} course={course} s={s.add} tag={tag} prefix={prefix} />}
      {report.Part && <report.Part open={report.open} onOpenChange={report.setOpen} button={button} code={course.code} name={course.name} s={s.report} tag={tag} />}
      {more.problem || add.problem || report.problem}
    </>,
    place,
  );
}

/** The one main action, at the bottom of a phone's screen in the place of the tab bar. The last thing in the page. */
export function CourseBottomBar(props: Props) {
  const bar = useRef<HTMLDivElement>(null);
  useBottomBar(bar);
  return (
    <div ref={bar} data-page-bar="" className="sticky bottom-0 z-40 mt-auto lg:hidden print:hidden">
      <BottomAction>
        <AddButton {...props} look="bar" />
      </BottomAction>
    </div>
  );
}

/** Tells the messages how high the bar is (components/toast.tsx). */
function useBottomBar(bar: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const watch = new ResizeObserver(() => {
      if (el.offsetHeight > 0) root.style.setProperty("--bottom-bar", `${el.offsetHeight}px`);
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      root.style.removeProperty("--bottom-bar");
    };
  }, [bar]);
}
