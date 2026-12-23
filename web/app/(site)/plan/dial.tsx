"use client";

import { CircleCheck, TriangleAlert } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { IconSwap } from "@/components/motion/icon-swap";
import { ectsText, fill, type S } from "@/lib/plan-text";

// The plan's total as a ring, and its verdicts.

let dialDrawn = false;

/**
 * The plan's ECTS against a target: the per-semester target times the semesters shown (not a degree total, which we
 * don't have), labelled as such. A single-colour arc (DESIGN.md); the whole sentence for screen readers and on hover.
 */
export function Dial({ s, total, goal, per, semesters, locale }: { s: S; total: number; goal: number; per: number; semesters: number; locale: "en" | "da" }) {
  const c = 2 * Math.PI * 52;
  const f = goal ? Math.min(total / goal, 1) : 0;
  const said = fill(s.dialSr, { n: ectsText(total, locale), target: goal, per, semesters });
  // The arc draws in once per visit, when the first plan shows (T5); later edits and plan switches just set it (T7).
  const arc = useRef<SVGCircleElement>(null);
  useLayoutEffect(() => {
    if (dialDrawn) return;
    dialDrawn = true;
    if (f > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches) arc.current?.animate?.({ strokeDashoffset: [c, c * (1 - f)] }, { duration: 600, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the first show only
  }, []);
  return (
    <div className="relative grid size-32 shrink-0 place-items-center max-md:hidden" title={said}>
      <svg aria-hidden viewBox="0 0 120 120" className="absolute inset-0 -rotate-90">
        <circle cx="60" cy="60" r="52" fill="none" stroke="var(--border-hover)" strokeWidth="7" />
        <circle cx="60" cy="60" r="52" fill="none" stroke="var(--link)" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - f)} ref={arc} />
      </svg>
      <p className="relative flex flex-col items-center">
        <span className="sr-only">{said}</span>
        <span aria-hidden className="text-h2 font-bold tabular-nums">{ectsText(total, locale)}</span>
        <span aria-hidden className="label-mono text-muted-foreground">{s.dialTarget}</span>
        <span aria-hidden className="label-mono tabular-nums text-muted-foreground">{goal} ECTS</span>
      </p>
    </div>
  );
}

/** The icon crossfades when the verdict flips (T3); the count's digits keep their width as it changes (T21). */
export function Verdict({ warn, children }: { warn: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 px-3 py-2 tabular-nums">
      <IconSwap on={!warn} className="size-4 shrink-0" from={<TriangleAlert className="size-4 text-warning" />} to={<CircleCheck className="size-4 text-success" />} />
      {children}
    </li>
  );
}
