"use client";

import { EllipsisIcon } from "lucide-react";
import { fill } from "@/lib/format";
import type { CourseMenuProps } from "./course-menu-body";
import { useLater } from "./use-later";

const load = () => import("./course-menu-body");
export const DOTS = "tactile inline-flex size-(--control-sm) items-center justify-center rounded-md hover:bg-muted focus-visible:bg-card aria-expanded:bg-muted";

/** The "…" of a course card: what you can do with the course. The menu is loaded at the first press (PERF-03). */
export function CourseMenu(props: CourseMenuProps) {
  const menu = useLater(load);
  if (menu.Part) return <menu.Part {...props} />;
  return (
    <>
      <button type="button" data-card-menu={props.code} aria-haspopup="menu" aria-label={fill(props.s.open, { code: props.code })} {...menu.button} className={DOTS}>
        <EllipsisIcon aria-hidden strokeWidth={1.75} className="size-5" />
      </button>
      {menu.problem}
    </>
  );
}
