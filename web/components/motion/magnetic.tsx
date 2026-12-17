"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { atRest, magneticPull, springStep } from "./math";
import { FINE_HOVER, REDUCED, useMedia } from "./use-media";

const PULL = 6; // px, the button
const LABEL = 9; // px, the label (1.5×)
const RANGE = 48; // px around the button where the pull starts

/**
 * Magnetic call to action (T13, guidelines §2.7): within ~48 px of the pointer the button leans towards it (≤ 6 px) and
 * its label leans further (≤ 9 px), then springs back. Fine pointer with hover only; off under reduced motion. One
 * primary CTA per expressive page, never dense UI.
 *
 * It moves this wrapper (not the button, whose `:active` scale stays its own) and the element inside marked
 * `data-magnetic-label`. Usage: `<Magnetic><a className={buttonVariants()}><span data-magnetic-label>Open</span></a></Magnetic>`.
 */
export function Magnetic({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const fine = useMedia(FINE_HOVER);
  const reduced = useMedia(REDUCED);
  const on = fine && !reduced;

  useEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const label = el.querySelector<HTMLElement>("[data-magnetic-label]");
    let x = 0, y = 0, vx = 0, vy = 0, tx = 0, ty = 0, raf = 0, last = 0;
    const apply = (px: number, py: number) => {
      el.style.transform = px || py ? `translate(${px}px, ${py}px)` : "";
      if (label) label.style.transform = px || py ? `translate(${(px * LABEL) / PULL}px, ${(py * LABEL) / PULL}px)` : "";
    };
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000 || 0.016);
      last = now;
      [x, vx] = springStep(x, vx, tx, dt);
      [y, vy] = springStep(y, vy, ty, dt);
      if (atRest(x, vx, tx) && atRest(y, vy, ty)) {
        x = tx;
        y = ty;
        raf = 0;
      } else raf = requestAnimationFrame(tick);
      apply(x, y);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      const r = el.getBoundingClientRect();
      // The layout box: subtract the current offset so the field doesn't follow its own pull.
      const cx = r.left - x + r.width / 2;
      const cy = r.top - y + r.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const near = Math.abs(dx) < r.width / 2 + RANGE && Math.abs(dy) < r.height / 2 + RANGE;
      tx = near ? magneticPull(dx, PULL) : 0;
      ty = near ? magneticPull(dy, PULL) : 0;
      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    // The pointer left the window: let go.
    const out = (e: PointerEvent) => {
      if (!e.relatedTarget) move(new PointerEvent("pointermove", { pointerType: "mouse", clientX: -1e4, clientY: -1e4 }));
    };
    addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerout", out);
    return () => {
      removeEventListener("pointermove", move);
      document.removeEventListener("pointerout", out);
      cancelAnimationFrame(raf);
      apply(0, 0);
    };
  }, [on]);

  return (
    <span ref={ref} className={`inline-block ${className}`}>
      {children}
    </span>
  );
}
