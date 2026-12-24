"use client";

import { type ComponentType, type ReactNode, useEffect, useRef, useState } from "react";
import type { CompassDepartment, Load, WorkloadLimits } from "@/lib/compass";
import { savesData, whenIdle } from "@/lib/when-idle";

/** The course under the pointer. Title and average are null until they are fetched, or when there are none. */
export type Chosen = { code: string; title: string | null; workload: number; average: number | null };
export type CompassLiveProps = {
  /** The courses as `packCourses` makes them. */
  pack: string;
  departments: CompassDepartment[];
  limits: WorkloadLimits;
  /** The course the needle points at while nobody touches the dial. */
  best: string | null;
  /** Codes of the search results: their dots stand out and all others become pale. */
  results: string[];
  /** Everything before the code in a course's address: "/course/". */
  courseHref: string;
  /** JSON with `{ [code]: [title, average grade or null] }`, fetched when a pointer first enters the dial. */
  titlesHref?: string;
  strings: { workload: string; of5: string; average: string; few: string; smallSample: string; words: Record<Load, string> };
  /** Locale of the numbers. */
  tag?: string;
  onChoose?: (course: Chosen | null) => void;
};

/**
 * Swaps the server's still of the compass (`children`) for the live one (ADR-012): only once it is near the screen and the
 * page is idle, as its own chunk (outside first-load JS). Under reduced motion, Save-Data or on a low-end device the
 * still stays; only when the results change without a new page does a canvas draw the new state, at once and unmoving.
 */
export function CompassIsland({ children, className, ...props }: CompassLiveProps & { children: ReactNode; className?: string }) {
  const [Live, setLive] = useState<ComponentType<CompassLiveProps & { still: boolean }> | null>(null);
  const [still, setStill] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const state = `${props.best} ${props.results.join()}`;
  const [first] = useState(state);
  const changed = state !== first;
  useEffect(() => {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const lowEnd = (nav.hardwareConcurrency || 8) < 4 || (nav.deviceMemory ?? 8) < 4;
    const less = matchMedia("(prefers-reduced-motion: reduce)");
    const calm = () => less.matches || savesData() || lowEnd;
    const setting = () => setStill(calm());
    setting();
    less.addEventListener("change", setting);
    return () => less.removeEventListener("change", setting);
  }, []);
  useEffect(() => {
    if (still && !changed) return;
    let live = true;
    let stop = () => {};
    const load = () => void import("./live").then((m) => live && setLive(() => m.CompassLive), () => {});
    const seen = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      seen.disconnect();
      if (changed) load();
      else stop = whenIdle(load);
    }, { rootMargin: "200px" });
    if (box.current) seen.observe(box.current);
    return () => {
      live = false;
      seen.disconnect();
      stop();
    };
  }, [still, changed]);
  return (
    <div ref={box} className={className}>
      {Live && (!still || changed) ? <Live {...props} still={still} /> : children}
    </div>
  );
}
