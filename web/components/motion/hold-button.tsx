"use client";

import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { holdAnnouncement, type HoldEvent, type HoldPhase, holdReducer } from "./hold";
import { useReducedMotion } from "./use-media";

export type HoldStrings = {
  /** Visible label, e.g. "Hold to delete". */
  label: ReactNode;
  /** Description (aria-describedby), e.g. "Press and hold to delete this plan." */
  hint: string;
  /** Announced when the hold starts, e.g. "Keep holding". */
  holding: string;
  /** Announced when released early, e.g. "Cancelled". */
  cancelled: string;
  /** Description and announcement for a click with no press (assistive tech), e.g. "Press again to confirm". */
  armed: string;
  /** Announced when it fires, e.g. "Deleted". */
  done: string;
};

const HOLD_MS = 1200;
const DRAIN_MS = 300;
const ARMED_MS = 5000;
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * Hold to confirm (T12, guidelines §2.3) for destructive, irreversible actions. Holding fills the button (linear,
 * because it tracks time; JS-timed so reduced motion still shows it); releasing early drains it back in 300 ms.
 * Keyboard: Enter or Space held down. A click with no press before it (screen readers, voice control) arms the button
 * ("Press again to confirm", via aria-describedby and a live region); a second click confirms. Pointercancel, leaving,
 * scrolling, blur and becoming disabled drain it (the context menu is only suppressed: Android fires it on a touch
 * long-press). Announces start, cancel, armed and done; never progress.
 *
 * Focus: if `onConfirm` removes the button (deleting the row it sits in), move focus yourself, e.g. to the list
 * heading or the next row, or keyboard and screen-reader users are dropped on <body>.
 *
 * CSS hooks: `.hold-button` (the button), `--hold` (0–1, the fill), `data-phase` (idle|holding|draining|armed|done).
 */
export function HoldButton({
  onConfirm,
  strings,
  className = buttonVariants({ variant: "destructive" }),
  disabled,
}: {
  onConfirm: () => void;
  strings: HoldStrings;
  /** Button classes (default: the destructive button). */
  className?: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [phase, setPhase] = useState<HoldPhase>("idle");
  // n remounts the live region's text, so the same message (a second "Press again to confirm") is announced again.
  const [said, setSaid] = useState({ text: "", n: 0 });
  const phaseRef = useRef<HoldPhase>("idle");
  const progress = useRef(0);
  const frame = useRef(0);
  const engaged = useRef(false);
  // The last press started from armed (see the click event in hold.ts); used up by the next click, cleared on disarm.
  const armedPress = useRef(false);
  const reduced = useReducedMotion();
  // rAF callbacks outlive renders: they read the latest props from here.
  const live = useRef({ onConfirm, strings, reduced });
  useLayoutEffect(() => {
    live.current = { onConfirm, strings, reduced };
  });
  const hintId = useId();

  const paint = (p: number) => {
    progress.current = p;
    ref.current?.style.setProperty("--hold", String(p));
  };

  const send = (e: HoldEvent) => {
    const from = phaseRef.current;
    const to = holdReducer(from, e);
    if (to === from) return;
    if (from === "armed") armedPress.current = to === "holding";
    phaseRef.current = to;
    setPhase(to);
    const say = holdAnnouncement(from, to);
    const { strings: t } = live.current;
    if (say) setSaid(({ n }) => ({ text: say === "start" ? t.holding : say === "cancel" ? t.cancelled : say === "armed" ? t.armed : t.done, n: n + 1 }));
    cancelAnimationFrame(frame.current);
    if (to === "holding") {
      // Start from the frame's own timestamp (resuming a partial fill after a drain was interrupted).
      let t0 = -1;
      const tick = (now: number) => {
        if (t0 < 0) t0 = now - progress.current * HOLD_MS;
        const p = Math.min(1, (now - t0) / HOLD_MS);
        paint(p);
        if (p >= 1) send({ type: "complete" });
        else frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    } else if (to === "draining") {
      const p0 = progress.current;
      if (live.current.reduced) {
        paint(0);
        send({ type: "drained" });
        return;
      }
      let t0 = -1;
      const tick = (now: number) => {
        if (t0 < 0) t0 = now;
        const t = Math.min(1, (now - t0) / DRAIN_MS);
        paint(p0 * (1 - easeOut(t)));
        if (t >= 1) send({ type: "drained" });
        else frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    } else if (to === "done") {
      paint(1);
      live.current.onConfirm();
    } else if (to === "idle") {
      paint(0);
    }
  };

  // Armed times out; done resets after the success has shown.
  useEffect(() => {
    if (phase !== "armed" && phase !== "done") return;
    const t = setTimeout(() => send({ type: phase === "armed" ? "disarm" : "reset" }), phase === "armed" ? ARMED_MS : 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- send reads refs only
  }, [phase]);

  // While a pointer holds, a scroll abandons the hold (a finger that scrolls was not meant as a hold). Not for keys:
  // focusing the button can start a smooth scroll that would cancel an Enter hold that just began.
  useEffect(() => {
    if (phase !== "holding") return;
    const cancel = () => engaged.current && send({ type: "cancel" });
    addEventListener("scroll", cancel, { capture: true, passive: true });
    return () => removeEventListener("scroll", cancel, { capture: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- send reads refs only
  }, [phase]);

  // Disabled mid-hold (e.g. the parent started saving): abandon the hold.
  useEffect(() => {
    if (disabled) send({ type: "cancel" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- send reads refs only
  }, [disabled]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const isKey = (k: string) => k === "Enter" || k === " ";

  return (
    <>
      <button
        ref={ref}
        type="button"
        disabled={disabled}
        aria-describedby={hintId}
        data-phase={phase}
        className={`hold-button ${className}`}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          engaged.current = true;
          send({ type: "press" });
        }}
        onPointerUp={() => {
          send({ type: "release" });
          // The click (if any) is dispatched right after pointerup, before timers: it still sees `engaged`.
          setTimeout(() => (engaged.current = false), 0);
        }}
        onPointerLeave={() => send({ type: "cancel" })}
        onPointerCancel={() => send({ type: "cancel" })}
        // No cancel: Android Chrome fires contextmenu on a touch long-press (~450 ms), mid-hold.
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (!isKey(e.key)) return;
          e.preventDefault(); // Enter would click on keydown, Space on keyup: the hold decides instead.
          if (!e.repeat) send({ type: "press" });
        }}
        onKeyUp={(e) => {
          if (!isKey(e.key)) return;
          e.preventDefault();
          send({ type: "release" });
        }}
        onBlur={() => send({ type: phaseRef.current === "armed" ? "disarm" : "cancel" })}
        onClick={(e) => {
          const was = engaged.current;
          engaged.current = false;
          // detail 0: a synthetic click (screen readers also fake pointer events before it), so it may arm.
          const armed = armedPress.current;
          armedPress.current = false;
          send({ type: "click", engaged: was && e.detail !== 0, armed });
        }}
      >
        <span aria-hidden className="hold-fill" />
        <span className="relative inline-flex items-center gap-[inherit]">{strings.label}</span>
        <span id={hintId} hidden>
          {phase === "armed" ? strings.armed : strings.hint}
        </span>
      </button>
      {/* Outside the button, so the announcement is not part of its name. */}
      <span role="status" className="sr-only">
        <span key={said.n}>{said.text}</span>
      </span>
    </>
  );
}
