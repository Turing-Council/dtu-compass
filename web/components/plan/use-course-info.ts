"use client";

import { useEffect, useRef, useState } from "react";
import { courseInfo, type CourseInfo, type Failed } from "@/app/(site)/plan/actions";
import type { Plan } from "@/lib/plan";
import type { Info } from "@/lib/plan-view";

const INFO_KEY = "plan-courses"; // course titles and slots, so a plan still reads well offline
const isFailed = (x: unknown): x is Failed => !!x && typeof x === "object" && "error" in x;

/**
 * The facts (title, ECTS, slots, periods) of the plan's courses, fetched once per code and kept for reading offline.
 * `addInfo` takes a course a search or suggestion has already brought. `online` (useOnline) retries what failed.
 */
export function useCourseInfo(plan: Plan | null, online: number) {
  const [info, setInfo] = useState<Info>({});
  const fetched = useRef(new Set<string>());

  // The course cache (localStorage is only readable after hydration).
  useEffect(() => {
    try {
      setInfo(JSON.parse(localStorage.getItem(INFO_KEY) ?? "{}") ?? {}); // eslint-disable-line react-hooks/set-state-in-effect
    } catch {
      // a broken cache is only a cache
    }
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
        setInfo((old) => {
          const next = { ...old, ...Object.fromEntries(res.map((c) => [c.code, c])) };
          try {
            localStorage.setItem(INFO_KEY, JSON.stringify(Object.fromEntries(Object.entries(next).slice(-300))));
          } catch {
            // cache only
          }
          return next;
        });
      },
      () => list.forEach((c) => fetched.current.delete(c)),
    );
  }, [missing, online]);

  const addInfo = (c: CourseInfo) => setInfo((old) => (old[c.code] ? old : { ...old, [c.code]: c }));
  return { info, addInfo };
}
