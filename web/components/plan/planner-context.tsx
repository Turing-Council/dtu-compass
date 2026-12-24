"use client";

import { createContext, type ReactNode, use } from "react";
import type { LocalPlan, Plan } from "@/lib/plan";
import type { PlannerState } from "./use-planner";

// How the parts of /plan reach the planner: planner.tsx provides usePlanner's state, parts below it read it. Windows
// that /plans also opens take plain properties instead and do not use this.

const Context = createContext<PlannerState | null>(null);

export function PlannerProvider({ value, children }: { value: PlannerState; children: ReactNode }) {
  return <Context value={value}>{children}</Context>;
}

export function usePlannerState(): PlannerState {
  const state = use(Context);
  if (!state) throw new Error("usePlannerState needs a PlannerProvider above it");
  return state;
}

/** For parts that stand only where a plan is open: the plan and its history, never null. */
export function useOpenPlan(): { active: LocalPlan; plan: Plan } {
  const { active, plan } = usePlannerState();
  if (!active || !plan) throw new Error("useOpenPlan needs an open plan");
  return { active, plan };
}
