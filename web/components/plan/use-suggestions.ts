"use client";

import { useState } from "react";
import { type CourseInfo, type Failed, fillTerm } from "@/app/(site)/plan/actions";
import { type Plan, stripGrades } from "@/lib/plan";
import { fillFits } from "@/lib/plan-checks";
import { fill, type S } from "@/lib/plan-text";

/**
 * "Fill this term" (PLAN-07): `ask(term, sum)` (`sum`: the semester's ECTS now) asks for courses that fit. `suggest` is
 * null while they load, a sentence when there are none to show, else the list and how many were left out as too big.
 */
export function useSuggestions(s: S, plan: Plan) {
  const [suggest, setSuggest] = useState<{ list: CourseInfo[]; over: number } | string | null>(null);
  async function ask(term: string, sum: number) {
    if (!plan.items.length) return setSuggest(s.fillNeedCourses);
    setSuggest(null);
    const res = await fillTerm(stripGrades(plan), term).catch((): Failed => ({ error: "unavailable" }));
    if ("error" in res) return setSuggest(res.error === "limited" ? s.limited : s.paused);
    // Don't suggest a course that takes the semester more than 5 ECTS over the target (PLAN-05's own margin).
    const fits = fillFits(res, sum, plan.ects_target);
    setSuggest(fits.length ? { list: fits, over: res.length - fits.length } : res.length ? fill(s.fillOver, { n: res.length }) : s.fillNone);
  }
  return { suggest, ask };
}
