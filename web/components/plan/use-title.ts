"use client";

import { useEffect, useState } from "react";
import type { LocalPlan, Plan } from "@/lib/plan";
import { renameChange } from "@/lib/plan-changes";

/** The name field: a draft of the plan's title, set again when another plan or version shows; `rename` saves it. */
export function useTitle(plan: Plan, active: LocalPlan, edit: (fn: (p: Plan) => Plan, label: string) => void) {
  const [title, setTitle] = useState(plan.title);
  useEffect(() => {
    setTitle(plan.title); // eslint-disable-line react-hooks/set-state-in-effect
  }, [plan.title, active.id, active.cursor]);
  function rename() {
    const change = renameChange(plan, title);
    if (change) edit(change.edit, change.label);
    else setTitle(plan.title);
  }
  return { title, setTitle, rename };
}
