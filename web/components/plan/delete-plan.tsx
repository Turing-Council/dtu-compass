"use client";

import { Confirm } from "@/components/ui/dialog";
import { fill, type S } from "@/lib/plan-text";
import type { WindowProps } from "./panel-window";

export type DeletePlanProps = WindowProps & {
  /** t.plan.windows */
  s: S;
  /** The plan's name. */
  name: string;
  /** Where the plan is kept: it says what is lost. */
  where: "browser" | "account";
  onDelete: () => void;
};

/** Asks before a plan is deleted. It can't be brought back, so no copy of it may stay anywhere. */
export function DeletePlan({ s, name, where, onDelete, ...props }: DeletePlanProps) {
  return (
    <Confirm {...props} title={fill(s.deleteTitle, { name })} cancel={s.keepIt} action={s.deletePlan} onConfirm={onDelete}>
      {where === "browser" ? s.deleteBrowser : s.deleteAccount}
    </Confirm>
  );
}
