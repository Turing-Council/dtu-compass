"use client";

import { useEffect, useRef, useState } from "react";
import type { TerrainProps } from "@/components/grade-terrain-island";
import { TerrainView } from "@/components/grade-terrain-view";
import { LIMITS, scene, VIEW, type View } from "@/lib/terrain";

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

/**
 * The turnable grade terrain: a slow sway, a small tilt towards a mouse pointer, and drag to turn (a touch drag turns it
 * sideways only, so vertical scrolling still works). Stops rendering while off-screen or in a hidden tab (ADR-012).
 */
export function GradeTerrainLive({ rows, termLabels, hint }: TerrainProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(VIEW);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const base = { ...VIEW }; // where dragging left it
    const aim = { yaw: 0, pitch: 0 }; // tilt towards the pointer
    const off = { yaw: 0, pitch: 0 }; // `aim`, eased
    let drag: { id: number; x: number; y: number; yaw: number; pitch: number } | null = null;
    let raf = 0;
    let last = 0;
    let t = 0; // sway clock: starts at 0, so the first frame is the still's pose
    let onScreen = true;

    const frame = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      if (!drag) t += dt;
      const k = 1 - Math.exp(-dt / 180);
      off.yaw += (aim.yaw - off.yaw) * k;
      off.pitch += (aim.pitch - off.pitch) * k;
      setView({
        yaw: clamp(base.yaw + off.yaw + 7 * Math.sin(t / 2600), LIMITS.yaw),
        pitch: clamp(base.pitch + off.pitch + 2.5 * Math.sin(t / 3700), LIMITS.pitch),
      });
      raf = requestAnimationFrame(frame);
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
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: base.yaw + off.yaw, pitch: base.pitch + off.pitch };
      aim.yaw = aim.pitch = off.yaw = off.pitch = 0;
      el.setPointerCapture(e.pointerId);
      setDragging(true);
    };
    const move = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) {
        base.yaw = clamp(drag.yaw + (e.clientX - drag.x) * 0.3, LIMITS.yaw);
        if (e.pointerType === "mouse") base.pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.2, LIMITS.pitch);
      } else if (!drag && fine.matches && e.pointerType === "mouse") {
        const r = el.getBoundingClientRect();
        aim.yaw = ((e.clientX - r.left) / r.width - 0.5) * 12;
        aim.pitch = ((e.clientY - r.top) / r.height - 0.5) * 6;
      }
    };
    const up = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      setDragging(false);
    };
    const leave = () => {
      if (!drag) aim.yaw = aim.pitch = 0;
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);
    run();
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
      <p aria-hidden className="label-mono absolute top-0 left-0 text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}
