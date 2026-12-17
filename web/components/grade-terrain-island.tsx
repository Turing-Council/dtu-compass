"use client";

import { type ComponentType, type ReactNode, useEffect, useState } from "react";
import { useInViewOnce } from "@/components/motion/use-in-view-once";
import type { TerrainRow } from "@/lib/terrain";

export type TerrainProps = { rows: TerrainRow[]; termLabels: string[]; hint: string };

/**
 * Swaps the server-rendered still of the grade terrain for the live, turnable one (ADR-012): only once it is on screen
 * and the page is idle, as its own chunk (outside first-load JS), and never under reduced motion, Save-Data or on a low-end device,
 * where the still stays. The live version starts from the still's exact pose, so the swap does not show.
 * If the picture mounts below the fold (phones), it rises into view once, bottom up, when first scrolled to (T5); the
 * wrapper outlives the still → live swap, so that never replays.
 */
export function GradeTerrainIsland({ children, ...props }: TerrainProps & { children: ReactNode }) {
  const [Live, setLive] = useState<ComponentType<TerrainProps> | null>(null);
  const [box, reveal] = useInViewOnce<HTMLDivElement>("home-terrain");
  useEffect(() => {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    const lowEnd = (nav.hardwareConcurrency || 8) < 4 || (nav.deviceMemory ?? 8) < 4;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || nav.connection?.saveData || lowEnd) return;
    let live = true;
    let id = 0;
    const load = () => void import("./grade-terrain-live").then((m) => live && setLive(() => m.GradeTerrainLive), () => {});
    // Safari has no requestIdleCallback.
    const idle = typeof requestIdleCallback === "function";
    // Below the fold (phones), the chunk loads only if the reader scrolls to the picture.
    const seen = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      seen.disconnect();
      id = idle ? requestIdleCallback(load, { timeout: 3000 }) : window.setTimeout(load, 1200);
    }, { rootMargin: "200px" });
    if (box.current) seen.observe(box.current);
    return () => {
      live = false;
      seen.disconnect();
      if (idle) cancelIdleCallback(id);
      else clearTimeout(id);
    };
  }, [box]);
  return (
    <div ref={box} data-reveal={reveal} data-reveal-dir="up" className="[animation-duration:650ms]">
      {Live ? <Live {...props} /> : children}
    </div>
  );
}
