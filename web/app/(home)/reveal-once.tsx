"use client";

import type { ReactNode } from "react";
import { useInViewOnce } from "@/components/motion/use-in-view-once";

/**
 * A below-the-fold Home block that wipes in once, left to right, the first time it scrolls into view (T5). Visible as
 * rendered without JS, on screen at mount, on a later visit in the same session and under reduced motion.
 */
export function RevealOnce({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const [ref, state] = useInViewOnce<HTMLDivElement>(id);
  return (
    <div ref={ref} data-reveal={state} className={className}>
      {children}
    </div>
  );
}
