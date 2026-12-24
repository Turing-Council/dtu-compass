"use client";

import { useRouter } from "next/navigation";
import { toast } from "@/components/toast";
import type { Plan } from "@/lib/plan";
import { fill } from "@/lib/plan-text";
import { usePlannerState } from "./planner-context";
import { call } from "./api";

/** What the plans menu and the windows both do. With the list full, "You already have 5 plans" comes first and goes on after it. */
export function usePlanActions() {
  const state = usePlannerState();
  const { w, prefix, full, openWindow, addPlan } = state;
  const router = useRouter();

  async function copyNow(plan: Plan) {
    const title = fill(w.copyOf, { name: plan.title || w.untitled }).slice(0, 120);
    if (await addPlan({ ...plan, title }, w.didCopy)) toast({ kind: "done", text: fill(w.copyMade, { name: title }) });
    else toast({ kind: "problem", text: w.notAdded });
  }
  /** `back`: the plan's name, which gets the focus after a window. */
  const newPlan = (back?: HTMLElement | null) => openWindow(full ? { kind: "full", then: "create" } : { kind: "create" }, back);
  const importPlan = (back?: HTMLElement | null) => (full ? openWindow({ kind: "full", then: "import" }, back) : router.push(`${prefix}/plan/import`));
  const copyPlan = (back?: HTMLElement | null) => (full ? openWindow({ kind: "full", then: "copy" }, back) : state.plan && void copyNow(state.plan));

  /** Deletes one plan of the list, open or not, for good. `key`: as in `choices`. */
  async function deleteOne(key: string): Promise<boolean> {
    if (!key.startsWith("acct:")) {
      state.local.drop(key);
      return true;
    }
    const id = key.slice(5);
    if (state.account?.open?.a.id === id) return state.deletePlan();
    const r = await call("/api/v1/delete_plan", { plan_id: id });
    if (r.status !== 200 && r.status !== 404) return false;
    await state.account?.loadAccount();
    return true;
  }
  return { newPlan, importPlan, copyPlan, copyNow, deleteOne, toImport: () => router.push(`${prefix}/plan/import`) };
}
