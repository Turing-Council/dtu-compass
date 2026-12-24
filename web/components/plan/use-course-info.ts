"use client";

import { useEffect, useRef, useState } from "react";
import { courseInfo, type CourseInfo } from "@/app/(site)/plan/actions";
import { COURSES_KEY, type Plan } from "@/lib/plan";
import type { Info } from "@/lib/plan-view";
import { isFailed } from "./api";

/** What this browser keeps: course titles and slots, so a plan still reads well offline. A broken cache is only a cache. */
function keptInfo(): Info {
  try {
    return JSON.parse(localStorage.getItem(COURSES_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

/**
 * The facts (title, ECTS, slots, periods) of the plan's courses, fetched once per code and kept for reading offline.
 * `addInfo` takes a course a search or suggestion has already brought. `online` (useOnline) retries what failed.
 */
export function useCourseInfo(plan: Plan | null, online: number) {
  const [info, setInfo] = useState<Info>({});
  const fetched = useRef(new Set<string>());

  // The course cache (localStorage is only readable after hydration).
  useEffect(() => {
    setInfo(keptInfo()); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);

  // Course details for codes we don't know yet (once per code per visit).
  const missing = plan ? [...new Set(plan.items.map((i) => i.code))].filter((c) => !info[c]).join(",") : "";
  useEffect(() => {
    const list = missing.split(",").filter((c) => c && !fetched.current.has(c));
    if (!list.length) return;
    list.forEach((c) => fetched.current.add(c));
    void courseInfo(list).then(
      (res) => {
        if (isFailed(res)) {
          list.forEach((c) => fetched.current.delete(c));
          return;
        }
        const found = Object.fromEntries(res.map((c) => [c.code, c]));
        setInfo((old) => ({ ...old, ...found }));
        try {
          // On top of what is kept, not of `info`: that still has the courses of a plan deleted in this visit.
          localStorage.setItem(COURSES_KEY, JSON.stringify(Object.fromEntries(Object.entries({ ...keptInfo(), ...found }).slice(-300))));
        } catch {
          // cache only
        }
      },
      () => list.forEach((c) => fetched.current.delete(c)),
    );
  }, [missing, online]);

  const addInfo = (c: CourseInfo) => setInfo((old) => (old[c.code] ? old : { ...old, [c.code]: c }));
  return { info, addInfo };
}
