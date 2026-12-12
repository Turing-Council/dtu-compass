"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { buttonVariants } from "@/components/ui/button-variants";
import { STEPS } from "@/lib/tour";
import type { TourStrings } from "./tour-welcome";

export type TourProps = { s: TourStrings; step: number; onGo: (n: number) => void; onEnd: (how: "done" | "skipped") => void };

const isPhone = () => matchMedia("(max-width: 767px)").matches;

/** The first of `sels` that is on the page and visible (a `display: none` breakpoint variant has no size). */
function target(sels: string[]): HTMLElement | null {
  for (const sel of sels) {
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

/**
 * The spotlight tour (I-6), modelled on myfood's tour: a dimmed page with one zone cut out, and a small card with the
 * step, `n / total`, back, next and skip. Not modal: the page stays usable. Focus moves into the card on every step and
 * goes back where it was when the tour ends; arrows move, Enter on the card goes on, Escape skips. With reduced motion
 * the page jumps to the zone and nothing slides.
 */
export default function Tour({ s, step, onGo, onEnd }: TourProps) {
  const spot = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const def = STEPS[step];
  const text = s.steps[def.id];
  const last = step === STEPS.length - 1;
  const next = () => (last ? onEnd("done") : onGo(step + 1));

  useEffect(() => {
    const before = document.activeElement;
    // The button that started it may be gone (the welcome prompt, or the step came from another page): then the main region.
    return () => (before instanceof HTMLElement && before !== document.body && before.isConnected ? before : document.getElementById("main"))?.focus();
  }, []);

  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let scrolled = false;
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const c = card.current;
        const sp = spot.current;
        if (!c || !sp) return;
        const phone = isPhone();
        const el = target([...(phone ? (def.phone ?? []) : []), ...def.sel]);
        if (el && !scrolled) {
          scrolled = true;
          el.scrollIntoView({ block: phone ? "start" : "center", behavior: reduce ? "instant" : "smooth" });
        }
        const [vw, vh, m, pad] = [innerWidth, innerHeight, 12, 6];
        const [cw, ch] = [c.offsetWidth, c.offsetHeight];
        if (!el) {
          sp.hidden = true;
          c.style.left = `${Math.max(m, (vw - cw) / 2)}px`;
          c.style.top = `${Math.max(m, (vh - ch) / 2)}px`;
          return;
        }
        const r = el.getBoundingClientRect();
        sp.hidden = false;
        Object.assign(sp.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px` });
        let top = r.bottom + pad + m; // below the zone
        let left = Math.min(Math.max(m, r.left), vw - cw - m);
        if (top + ch > vh - m) top = r.top - pad - m - ch; // above it
        if (top < m && vw - r.right - pad - m >= cw + m) {
          // A tall zone with room beside it (wide screens): to its right.
          left = r.right + pad + m;
          top = Math.min(Math.max(m, r.top), vh - ch - m);
        } else if (top < m) top = vh - ch - m; // otherwise (phones): the bottom of the screen
        // Always on screen, also while the page scrolls to a zone that is still off it.
        c.style.top = `${Math.min(Math.max(m, top), vh - ch - m)}px`;
        c.style.left = `${left}px`;
      });
    };
    place();
    // Islands (+ Plan, the planner, the assistant dock) render after the page: place again when they arrive.
    const watch = new MutationObserver(place);
    watch.observe(document.body, { childList: true, subtree: true });
    addEventListener("resize", place);
    addEventListener("scroll", place, true);
    card.current?.focus();
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      removeEventListener("resize", place);
      removeEventListener("scroll", place, true);
    };
  }, [def]);

  return createPortal(
    <>
      {/* The cut-out: one huge shadow dims everything around it; clicks go through to the page. */}
      <div ref={spot} hidden aria-hidden className="pointer-events-none fixed z-[60] rounded-lg shadow-[0_0_0_200vmax_rgb(2_9_47/0.55)] ring-2 ring-ring motion-safe:transition-[top,left,width,height] motion-safe:duration-200" />
      <div
        ref={card}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body tour-keys"
        tabIndex={-1}
        onKeyDown={(e) => {
          // Only while focus is in the card: Escape in the page (a menu, the assistant) is not a skip.
          if (e.defaultPrevented) return;
          if (e.key === "Escape") onEnd("skipped");
          else if (e.key === "ArrowRight" || (e.key === "Enter" && e.target === e.currentTarget)) next();
          else if (e.key === "ArrowLeft" && step > 0) onGo(step - 1);
          else return;
          e.preventDefault();
        }}
        style={{ top: 12, left: 12 }}
        className="fixed z-[61] w-[min(22rem,calc(100vw-1.5rem))] rounded-lg border border-border-strong bg-popover p-4 text-popover-foreground shadow-[0_8px_24px_var(--focus-shadow)] outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="label-mono text-muted-foreground">{s.count.replace("{n}", String(step + 1)).replace("{total}", String(STEPS.length))}</p>
          <button type="button" className={buttonVariants({ variant: "ghost", size: "sm" })} onClick={() => onEnd("skipped")}>
            {s.skip}
          </button>
        </div>
        <p id="tour-title" className="mt-2 font-semibold">
          {text.title}
        </p>
        <p id="tour-body" className="mt-1 text-caption text-muted-foreground">
          {text.body}
        </p>
        <p id="tour-keys" className="sr-only">
          {s.keys}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          {step > 0 && (
            <button type="button" className={buttonVariants({ variant: "secondary" })} onClick={() => onGo(step - 1)}>
              {s.back}
            </button>
          )}
          <button type="button" className={buttonVariants()} onClick={next}>
            {last ? s.done : s.next}
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
