"use client";

import { type Plan, stripGrades } from "@/lib/plan";
import { planFileName } from "@/lib/plan-text";

/** Gives the student a file made here. */
export function saveFile(content: string, type: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** PLAN-01: exported JSON never includes grades. */
export const downloadPlan = (plan: Plan) => saveFile(JSON.stringify(stripGrades(plan), null, 2), "application/json", planFileName(plan.title));
