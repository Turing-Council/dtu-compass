"use client";

import { type ReactNode, useEffect, useState } from "react";
import { ConfirmCheck } from "@/components/motion/confirm-check";

/** A success note with a check that draws and pulses once on mount (T1), then stays drawn. Key it per message. */
export function Confirmed({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = requestAnimationFrame(() => setOn(true)); // a frame without the attribute first, so the check draws
    return () => cancelAnimationFrame(f);
  }, []);
  return (
    <span className="confirm-host inline-flex items-center gap-2" data-done={on ? "" : undefined}>
      <ConfirmCheck className="size-4 shrink-0 text-success" />
      {children}
    </span>
  );
}
