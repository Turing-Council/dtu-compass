"use client";

import { CheckIcon, PlusIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { clearToast } from "@/components/toast";
import { useLater } from "@/components/use-later";
import type { AddCourse, AddStrings } from "./add-to-plan";
import { activePlan, itemIn, useMyPlans } from "./use-my-plan";

const load = () => import("./add-to-plan");

type Press = ReturnType<typeof useLater>["button"];
/** The press takes the last message away, so that it does not lie on what opens. */
export const quiet = (button: Press): Press => ({
  ...button,
  onClick: (e) => {
    clearToast();
    button.onClick(e);
  },
});

type Props = {
  course: AddCourse;
  s: AddStrings;
  tag: string;
  prefix: string;
  /** Its look, which can depend on whether the course is in the plan. */
  className: (inPlan: boolean) => string;
  /** No longer offered: only there when the plan has the course. */
  gone?: boolean;
  /** Several on a page: the button's name says the course too. */
  named?: boolean;
};

/** "Add to plan" or "✓ In your plan": the button, and the box it opens (add-to-plan.tsx), fetched when it is needed. */
export function AddButton({ course, s, tag, prefix, className, gone, named }: Props) {
  const inPlan = !!itemIn(activePlan(useMyPlans()), course.code);
  const button = useRef<HTMLButtonElement>(null);
  const add = useLater(load);
  const there = !gone || inPlan;
  const was = useRef(there);
  useEffect(() => {
    // It goes away with the course: the focus stays in the page.
    if (was.current && !there && document.activeElement === document.body) document.getElementById("main")?.focus({ preventScroll: true });
    was.current = there;
  }, [there]);
  if (!there) return null;
  const text = inPlan ? s.in : s.button;
  const Icon = inPlan ? CheckIcon : PlusIcon;
  return (
    <>
      <button ref={button} type="button" aria-haspopup="dialog" aria-label={named ? `${text}: ${course.code}` : undefined} {...quiet(add.button)} className={className(inPlan)}>
        <Icon aria-hidden strokeWidth={1.75} />
        {text}
      </button>
      {add.Part && <add.Part open={add.open} onOpenChange={add.setOpen} button={button} course={course} s={s} tag={tag} prefix={prefix} />}
      {add.problem}
    </>
  );
}
