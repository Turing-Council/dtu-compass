"use client";

import { useEffect, useRef, useState } from "react";
import type { TerrainProps } from "@/components/grade-terrain-island";
import { TerrainView } from "@/components/grade-terrain-view";
import { atRest, springStep, velocityTilt } from "@/components/motion/math";
import { band, coast, LIMITS, scene, VIEW, type View } from "@/lib/terrain";

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));
const MAX_FLICK = 0.12; // °/ms: the fastest a let-go drag coasts (about a third of the range)

/**
 * The turnable grade terrain: drag to turn (a touch drag turns it sideways only, so vertical scrolling still works) and a
 * small tilt towards a mouse pointer. Past its limits a drag stretches (rubber band) and springs back; a flick coasts on
 * and slows down; the "Drag to turn" hint leans (≤ 1.5°) with the drag's speed (T4, T19). Under reduced motion it turns
 * only as far as the pointer moves it. It renders only while a pointer moves it or it settles, never when idle,
 * off-screen or in a hidden tab (ADR-012).
 */
export function GradeTerrainLive({ rows, termLabels, hint }: TerrainProps) {
  const ref = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const [view, setView] = useState<View>(VIEW);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const raw = { ...VIEW }; // the pulled angle (may be past LIMITS; shown through `band`)
    const vel = { yaw: 0, pitch: 0 }; // °/ms after a flick
    const aim = { yaw: 0, pitch: 0 }; // tilt towards the pointer
    const off = { yaw: 0, pitch: 0 }; // `aim`, eased
    const tilt = { x: 0, v: 0, to: 0 }; // the hint's lean (°), a spring towards `to`
    let drag: { id: number; x: number; y: number; yaw: number; pitch: number } | null = null;
    let samples: { t: number; x: number; yaw: number; pitch: number }[] = [];
    let raf = 0;
    let last = 0;
    let onScreen = true;
    let shown = VIEW;

    const fit = (v: number, axis: "yaw" | "pitch") => (reduced.matches ? clamp(v, LIMITS[axis]) : band(v, axis));
    const show = () => {
      const v = { yaw: fit(raw.yaw + off.yaw, "yaw"), pitch: fit(raw.pitch + off.pitch, "pitch") };
      if (v.yaw !== shown.yaw || v.pitch !== shown.pitch) setView((shown = v));
      if (hintRef.current) hintRef.current.style.rotate = tilt.x ? `${tilt.x.toFixed(2)}deg` : "";
    };
    // Runs after input and keeps going only while something still moves: the pointer tilt, a coast or spring-back, the hint.
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(50, now - last));
      last = now;
      const k = 1 - Math.exp(-dt / 180);
      off.yaw += (aim.yaw - off.yaw) * k;
      off.pitch += (aim.pitch - off.pitch) * k;
      const eased = Math.abs(aim.yaw - off.yaw) < 0.02 && Math.abs(aim.pitch - off.pitch) < 0.02;
      if (eased) Object.assign(off, aim);
      if (!drag) {
        [raw.yaw, vel.yaw] = coast(raw.yaw, vel.yaw, dt, "yaw");
        [raw.pitch, vel.pitch] = coast(raw.pitch, vel.pitch, dt, "pitch");
      }
      tilt.to *= Math.exp(-dt / 80); // the lean follows the speed, so it fades when the pointer stops
      [tilt.x, tilt.v] = springStep(tilt.x, tilt.v, tilt.to, dt / 1000);
      const still = atRest(tilt.x, tilt.v, 0) && Math.abs(tilt.to) < 0.05;
      if (still) tilt.x = tilt.v = tilt.to = 0;
      const resting = !!drag || (!vel.yaw && !vel.pitch && raw.yaw === clamp(raw.yaw, LIMITS.yaw) && raw.pitch === clamp(raw.pitch, LIMITS.pitch));
      show();
      raf = eased && resting && still ? 0 : requestAnimationFrame(frame);
    };
    const run = () => {
      if (raf || !onScreen || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      if (onScreen) run();
      else stop();
    });
    io.observe(el);
    const visibility = () => (document.hidden ? stop() : run());
    document.addEventListener("visibilitychange", visibility);

    const fine = matchMedia("(hover: hover) and (pointer: fine)");
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      // Catch it where it is: fold the pointer tilt into the pulled angle (band is monotonic, so nothing jumps) and stop a coast.
      raw.yaw += off.yaw;
      raw.pitch += off.pitch;
      aim.yaw = aim.pitch = off.yaw = off.pitch = vel.yaw = vel.pitch = 0;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ...raw };
      samples = [];
      el.setPointerCapture(e.pointerId);
      setDragging(true);
    };
    const move = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) {
        raw.yaw = drag.yaw + (e.clientX - drag.x) * 0.3;
        if (e.pointerType === "mouse") raw.pitch = drag.pitch + (e.clientY - drag.y) * 0.2;
        if (reduced.matches) Object.assign(raw, { yaw: clamp(raw.yaw, LIMITS.yaw), pitch: clamp(raw.pitch, LIMITS.pitch) });
        samples = [...samples.slice(-3), { t: e.timeStamp, x: e.clientX, ...raw }];
        const [a, b] = [samples[0], samples.at(-1)!];
        if (!reduced.matches && b.t > a.t) tilt.to = velocityTilt(((b.x - a.x) / (b.t - a.t)) * 1000, 1.5, 0.0015);
      } else if (!drag && fine.matches && e.pointerType === "mouse") {
        const r = el.getBoundingClientRect();
        aim.yaw = ((e.clientX - r.left) / r.width - 0.5) * 12;
        aim.pitch = ((e.clientY - r.top) / r.height - 0.5) * 6;
      }
      run();
    };
    const up = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      setDragging(false);
      // The flick: speed over the last few samples, if the pointer was still moving when it let go (not a cancel).
      const [a, b] = [samples[0], samples.at(-1)];
      if (e.type === "pointerup" && !reduced.matches && a && b && b.t > a.t && e.timeStamp - b.t < 80) {
        vel.yaw = clamp((b.yaw - a.yaw) / (b.t - a.t), [-MAX_FLICK, MAX_FLICK]);
        vel.pitch = clamp((b.pitch - a.pitch) / (b.t - a.t), [-MAX_FLICK, MAX_FLICK]);
      }
      tilt.to = 0;
      run(); // coast, or spring back from past a limit
    };
    const leave = () => {
      if (drag) return;
      aim.yaw = aim.pitch = 0;
      run();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);
    return () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <div ref={ref} className={dragging ? "relative cursor-grabbing touch-pan-y" : "relative cursor-grab touch-pan-y"}>
      <TerrainView scene={scene(rows, view, termLabels)} />
      <p ref={hintRef} aria-hidden className="label-mono absolute top-0 left-0 origin-bottom-left text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}
