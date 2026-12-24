"use client";

import { useMemo, useState } from "react";
import { degreeTotal, planTerms, semesterGroups } from "@/lib/plan-view";
import { isMain, semesterOf, termAt } from "@/lib/plan";
import { usePlannerState } from "./planner-context";

/** The terms of the open plan, its semesters (each by its first main term), and the one the page shows when nothing is picked. */
export function usePlanTerms() {
  const { active, plan, info, check, place } = usePlannerState();
  const [now] = useState(() => new Date()); // one time for the whole page, so nothing changes while it is read
  const rules = check.result?.requirements?.programme === plan?.programme ? (check.result?.requirements ?? null) : null;
  const total = plan ? degreeTotal(plan, rules) : null;
  const until = active?.until;
  const terms = useMemo(() => (plan ? planTerms(plan, info, { total, until }) : []), [plan, info, total, until]);
  const semesters = semesterGroups(terms).map((g) => g.find(isMain) ?? g[0]);
  const has = (t: string | null) => (t ? semesters.find((x) => semesterOf(x) === semesterOf(t)) : undefined);
  const term = has(place.term) ?? has(termAt(now)) ?? semesters[0] ?? "";
  return { terms, semesters, term, total, rules, now };
}
