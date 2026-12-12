"use client";

import { type ComponentType, type ReactNode, useEffect, useState } from "react";
import type { TerrainRow } from "@/lib/terrain";

export type TerrainProps = { rows: TerrainRow[]; termLabels: string[]; hint: string };

/**
 * Swaps the server-rendered still of the grade terrain for the live, turnable one (ADR-012): only once the page is
 * idle, as its own chunk (outside first-load JS), and never under reduced motion, Save-Data or on a low-end device,
 * where the still stays. The live version starts from the still's exact pose, so the swap does not show.
 */
export function GradeTerrainIsland({ children, ...props }: TerrainProps & { children: ReactNode }) {
  const [Live, setLive] = useState<ComponentType<TerrainProps> | null>(null);
  useEffect(() => {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    const lowEnd = (nav.hardwareConcurrency || 8) < 4 || (nav.deviceMemory ?? 8) < 4;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || nav.connection?.saveData || lowEnd) return;
    let live = true;
    const load = () => void import("./grade-terrain-live").then((m) => live && setLive(() => m.GradeTerrainLive), () => {});
    // Safari has no requestIdleCallback.
    const idle = typeof requestIdleCallback === "function";
    const id = idle ? requestIdleCallback(load, { timeout: 3000 }) : window.setTimeout(load, 1200);
    return () => {
      live = false;
      if (idle) cancelIdleCallback(id);
      else clearTimeout(id);
    };
  }, []);
  return Live ? <Live {...props} /> : children;
}
