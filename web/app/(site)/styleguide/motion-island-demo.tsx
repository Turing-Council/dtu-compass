"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useState } from "react";
import { MotionIsland } from "@/components/motion/lazy/island";
import { buttonVariants } from "@/components/ui/button-variants";

/** Proves the lazy path: loaded with dynamic() from motion-demo.tsx, so `motion` never reaches first-load JS. */
export default function MotionIslandDemo() {
  const [open, setOpen] = useState(false);
  return (
    <MotionIsland>
      <button type="button" className={buttonVariants({ variant: "secondary", size: "sm" })} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? "Hide" : "Show"} panel
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <m.div
            key="panel"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.12 } }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            style={{ transformOrigin: "top left" }}
            className="rounded-md border bg-surface-raised p-3 text-caption"
          >
            A presence animation (enter spring, faster exit).
          </m.div>
        )}
      </AnimatePresence>
    </MotionIsland>
  );
}
