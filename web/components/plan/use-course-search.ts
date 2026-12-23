"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { type CourseInfo, findCourses } from "@/app/(site)/plan/actions";

/**
 * Search-to-add (search_courses `auto`) behind a combobox: `q`/`setQuery` the field, `options` what was found, `active`
 * the highlighted one, `open` whether the list shows. `pick` hands a course to `onPick` and clears the field, `onKey`
 * gives the field its keys (arrows, Enter, Escape: closes the list, then `onClose`), `hide` closes the list.
 */
export function useCourseSearch(onPick: (c: CourseInfo) => void, onClose: () => void) {
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<CourseInfo[] | null>(null);
  const [active, setActive] = useState(0);
  const latest = useRef("");
  useEffect(() => {
    const query = q.trim();
    latest.current = query;
    if (!query) return;
    const timer = setTimeout(async () => {
      const found = await findCourses(query).catch(() => []);
      if (latest.current === query) {
        setOptions(found);
        setActive(0);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [q]);
  const open = q.trim() !== "" && options !== null;
  const hide = () => setOptions(null);
  const setQuery = (v: string) => {
    setQ(v);
    hide();
  };
  function pick(c: CourseInfo) {
    onPick(c);
    setQuery("");
  }
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      const code = q.trim().toUpperCase();
      const exact = options?.find((c) => c.code === code);
      if (exact) pick(exact);
      else if (open && options[active]) pick(options[active]);
    } else if (e.key === "ArrowDown" && open) {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === "ArrowUp" && open) {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (open) hide();
      else onClose();
    }
  }
  return { q, setQuery, options: options ?? [], active, setActive, open, pick, onKey, hide };
}
