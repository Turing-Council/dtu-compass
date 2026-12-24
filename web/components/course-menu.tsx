"use client";

import dynamic from "next/dynamic";
import { EllipsisIcon } from "lucide-react";
import { useState } from "react";
import { fill } from "@/lib/format";
import type { CourseMenuProps } from "./course-menu-body";

const Body = dynamic(() => import("./course-menu-body"), { ssr: false });
const prefetch = () => void import("./course-menu-body").catch(() => {});
export const DOTS = "tactile inline-flex size-(--control-sm) items-center justify-center rounded-md hover:bg-muted focus-visible:bg-card aria-expanded:bg-muted";

/** The "…" of a course card: what you can do with the course. The menu is loaded at the first press (PERF-03). */
export function CourseMenu(props: CourseMenuProps) {
  const [asked, setAsked] = useState(false);
  if (asked) return <Body {...props} />;
  return (
    <button type="button" aria-haspopup="menu" aria-expanded={false} aria-label={fill(props.s.open, { code: props.code })} onPointerEnter={prefetch} onFocus={prefetch} onClick={() => setAsked(true)} className={DOTS}>
      <EllipsisIcon aria-hidden strokeWidth={1.75} className="size-5" />
    </button>
  );
}
