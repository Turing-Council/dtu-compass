"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { courseInfo } from "@/app/(site)/plan/actions";
import type { Info } from "@/lib/plan-view";
import { curriculumCodes, type Requirements } from "@/lib/programme";

/**
 * The courses a programme's rules list (PLAN-13): their `titles`, fetched once when `wanted`, and `add(code)`, which
 * calls `onAdd` with the course's periods (asked for first if not there yet): they decide the term.
 */
export function useProgrammeCourses(req: Requirements, wanted: boolean, onAdd: (code: string, periods: string[]) => void) {
  const [courses, setCourses] = useState<Info>({});
  const asked = useRef(new Set<string>());
  const adding = useRef(new Set<string>());
  const codes = useMemo(() => curriculumCodes(req), [req]);
  useEffect(() => {
    if (!wanted) return;
    const todo = codes.filter((c) => !asked.current.has(c));
    todo.forEach((c) => asked.current.add(c));
    for (let n = 0; n < todo.length; n += 100) {
      const batch = todo.slice(n, n + 100); // get_courses takes up to 100 codes
      const undo = () => batch.forEach((c) => asked.current.delete(c));
      courseInfo(batch).then((res) => (Array.isArray(res) ? setCourses((old) => ({ ...old, ...Object.fromEntries(res.map((c) => [c.code, c])) })) : undo()), undo);
    }
  }, [wanted, codes]);
  const titles = useMemo(() => Object.fromEntries(Object.values(courses).flatMap((c) => (c.title ? [[c.code, c.title]] : []))), [courses]);

  async function add(code: string) {
    if (adding.current.has(code)) return;
    adding.current.add(code);
    try {
      let periods = courses[code]?.periods;
      if (!periods) {
        const res = await courseInfo([code]).catch(() => []);
        periods = Array.isArray(res) ? (res[0]?.periods ?? []) : [];
      }
      onAdd(code, periods);
    } finally {
      adding.current.delete(code);
    }
  }
  return { titles, add };
}
