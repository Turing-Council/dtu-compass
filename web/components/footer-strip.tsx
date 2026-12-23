"use client";

import { useInViewOnce } from "@/components/motion/use-in-view-once";

const LINES = ["bg-accent-hcai", "bg-accent-mmc", "bg-accent-as"];

/**
 * The footer's three-band strip (whole-council motif). It wipes in left to right once, the first time it
 * scrolls into view on a page (T5); on screen at load, under reduced motion or without JS it is simply there.
 */
export function FooterStrip() {
  const [ref, state] = useInViewOnce<HTMLDivElement>("footer-strip");
  return (
    <div ref={ref} data-reveal={state} aria-hidden className="flex h-1">
      {LINES.map((c) => (
        <div key={c} className={`flex-1 ${c}`} />
      ))}
    </div>
  );
}
