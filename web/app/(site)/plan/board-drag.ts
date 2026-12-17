"use client";

import type { PointerEvent as ReactPointerEvent } from "react";
import { rubberBand, springStep, velocityTilt } from "@/components/motion/math";

// Drag a card to another term (PLAN-02), a mouse-only enhancement of "Move to…", which stays the accessible path
// (WCAG 2.5.7). Hand-written pointer events, rAF and WAAPI rather than `motion`'s drag: motion has no long-press and its
// snap-back would fight the Move view transition (plan review #12). Touch keeps the tap → sheet path, so pages scroll.
// React doesn't own the data-* attributes and the inline style set here, so a re-render mid-drag (the live region, the
// plan check) leaves them alone.

/** On the terms' container: while a card is dragged, every term but the one under the pointer steps back to 75 % (T6: muted
 * text keeps 4.5:1); the dragged card stays opaque, and the term it would land in gets the focus ring's outline. */
// The `!` resets undo the board's other dims while dragging (an open Add/Fill panel, an open card), so dims never stack
// to 56 % and the lifted card is never translucent.
export const DRAG_CSS =
  "[&[data-dragging]_[data-term]]:opacity-100! [&_[data-dragged]]:opacity-100! [&_[data-term]>:not(ul)]:transition-opacity [&[data-dragging]_[data-term]:not([data-drop])>:not(ul)]:opacity-75 [&[data-dragging]_[data-term]:not([data-drop])>ul>li:not([data-dragged])]:opacity-75 [&_[data-drop]]:rounded-lg [&_[data-drop]]:outline-2 [&_[data-drop]]:outline-offset-4 [&_[data-drop]]:outline-ring";

const SLOP = 4; // px before a press becomes a drag, so a click still opens the card
const EDGE = 64; // px from the viewport's top or bottom where the page starts scrolling
const BAND = 48; // px the card can be pulled past the planner's edge, with growing resistance (T4)

type Hooks = {
  /** The card is lifted: announce it. */
  lift: (item: string) => void;
  /** Dropped on another term: the same move as "Move to…". */
  drop: (item: string, term: string) => void;
  /** Escape, or let go anywhere but another term: the card goes back. */
  cancel: (item: string) => void;
};

/** Swallows the click that follows this pointerup; dropped after this task in case none comes. */
function eatClick() {
  const eat = (ev: Event) => (ev.stopPropagation(), ev.preventDefault());
  addEventListener("click", eat, { capture: true, once: true });
  setTimeout(() => removeEventListener("click", eat, { capture: true }));
}

/** onPointerDown of the terms' container (cards are found by delegation: the first part's button, `[data-item]`). */
export function dragCard(e: ReactPointerEvent<HTMLElement>, hooks: Hooks) {
  if (e.pointerType !== "mouse" || e.button !== 0) return;
  const box = e.currentTarget;
  const card = (e.target as Element).closest("button[data-item]")?.closest<HTMLElement>("li[data-card]");
  const from = card?.closest<HTMLElement>("[data-term]")?.dataset.term;
  if (!card || !from || !box.contains(card)) return;
  const item = card.dataset.card!;
  const id = e.pointerId;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sx = e.clientX + scrollX;
  const sy = e.clientY + scrollY;
  let x = e.clientX;
  let y = e.clientY;
  let lifted = false;
  let frame = 0;
  let target: HTMLElement | null = null;
  // Smoothed horizontal speed (px/s) and the tilt spring that follows it (T19).
  let vx = 0;
  let tilt = 0;
  let spin = 0;
  let lastX = x;
  let last = performance.now();

  const termAt = (cx: number, cy: number) => {
    const t = document.elementFromPoint(cx, cy)?.closest<HTMLElement>("[data-term]");
    return t && box.contains(t) && t.dataset.term !== from ? t : null;
  };
  // Where the card sits in the flow, in page coordinates (measured at lift, before it moves).
  let flow = { left: 0, top: 0, w: 0, h: 0 };
  /** The card follows the pointer in page coordinates (so auto-scroll carries it), resisting past the planner's edges (T4). */
  const offset = () => {
    const b = box.getBoundingClientRect();
    const edge = (d: number, lo: number, hi: number) => (d < lo ? lo + (reduced ? 0 : rubberBand(d - lo, BAND)) : d > hi ? hi + (reduced ? 0 : rubberBand(d - hi, BAND)) : d);
    const l = b.left + scrollX - flow.left;
    const t = b.top + scrollY - flow.top;
    return [edge(x + scrollX - sx, l, l + b.width - flow.w), edge(y + scrollY - sy, t, t + b.height - flow.h)];
  };
  let dx = 0;
  let dy = 0;

  function tick(now: number) {
    const dt = Math.min((now - last) / 1000, 0.05) || 1 / 60;
    last = now;
    // The plan changed under the drag (undo, another tab): this card is gone, so the drag is too.
    if (!card!.isConnected) return end("lost");
    const vy = Math.max(0, Math.min(y, innerHeight)); // the pointer can be outside the window
    if (vy < EDGE) scrollBy(0, -Math.ceil(((EDGE - vy) / EDGE) * 18));
    else if (vy > innerHeight - EDGE) scrollBy(0, Math.ceil(((vy - innerHeight + EDGE) / EDGE) * 18));
    vx += ((x - lastX) / dt - vx) * 0.25;
    lastX = x;
    if (!reduced) [tilt, spin] = springStep(tilt, spin, velocityTilt(vx), dt);
    [dx, dy] = offset();
    card!.style.transform = `translate(${dx}px, ${dy}px) rotate(${tilt}deg)`;
    const t = termAt(x, y);
    if (t !== target) {
      target?.removeAttribute("data-drop");
      t?.setAttribute("data-drop", "");
      target = t;
    }
    frame = requestAnimationFrame(tick);
  }

  function lift() {
    lifted = true;
    const r = card!.getBoundingClientRect();
    flow = { left: r.left + scrollX, top: r.top + scrollY, w: r.width, h: r.height };
    getSelection()?.removeAllRanges();
    document.documentElement.style.cursor = "grabbing";
    document.body.style.userSelect = "none";
    card!.style.pointerEvents = "none"; // so the term under the pointer is hit, not the card
    card!.setAttribute("data-dragged", "");
    box.setAttribute("data-dragging", "");
    hooks.lift(item);
    frame = requestAnimationFrame(tick);
  }

  function end(how: "drop" | "escape" | "lost", cx = x, cy = y) {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", up);
    removeEventListener("pointercancel", lose);
    removeEventListener("keydown", key, true);
    removeEventListener("blur", lose);
    if (!lifted) return;
    cancelAnimationFrame(frame);
    // The click that ends a drag must not open the card (after Escape, that's the button's release later on).
    if (how === "drop") eatClick();
    else if (how === "escape") addEventListener("pointerup", eatClick, { once: true, capture: true });
    document.documentElement.style.cursor = "";
    document.body.style.userSelect = "";
    target?.removeAttribute("data-drop");
    box.removeAttribute("data-dragging");
    const to = how === "drop" ? termAt(cx, cy)?.dataset.term : undefined;
    const settle = () => {
      card!.style.transform = card!.style.pointerEvents = "";
      card!.removeAttribute("data-dragged");
    };
    if (to) {
      // The card leaves this term, so this element unmounts; its lifted look and position are the Move view
      // transition's old snapshot, so it glides from where it was dropped. If it somehow stays, put it back.
      hooks.drop(item, to);
      setTimeout(() => card!.isConnected && settle(), 600);
      return;
    }
    if (card!.isConnected) hooks.cancel(item);
    // Back where it was: a short ease-out with a touch of overshoot that also untilts it; reduced motion jumps.
    const back = reduced ? null : card!.animate?.([{ transform: card!.style.transform }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(0.34, 1.3, 0.64, 1)" });
    card!.style.transform = "";
    if (back) back.finished.then(settle, settle);
    else settle();
  }

  function move(ev: PointerEvent) {
    if (ev.pointerId !== id) return;
    // The button is no longer down but no pointerup came (a Ctrl+click menu on a Mac, released outside the window).
    if (!(ev.buttons & 1)) return lose();
    x = ev.clientX;
    y = ev.clientY;
    if (!lifted && Math.hypot(x + scrollX - sx, y + scrollY - sy) > SLOP) lift();
  }
  const up = (ev: PointerEvent) => ev.pointerId === id && end("drop", ev.clientX, ev.clientY);
  // pointercancel of this pointer, or the window losing focus mid-drag (Cmd+Tab).
  const lose = (ev?: Event) => (!(ev instanceof PointerEvent) || ev.pointerId === id) && end("lost");
  function key(ev: KeyboardEvent) {
    if (ev.key !== "Escape" || !lifted) return;
    ev.preventDefault();
    ev.stopPropagation();
    end("escape");
  }
  addEventListener("pointermove", move);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", lose);
  addEventListener("keydown", key, true);
  addEventListener("blur", lose);
}
