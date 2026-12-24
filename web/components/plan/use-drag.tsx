"use client";

import { type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { isMain, type Item, period, semesterOf } from "@/lib/plan";
import { fill } from "@/lib/plan-text";
import { dropTerm } from "@/lib/plan-view";
import { aimFocus, menuOf } from "./focus";
import { useItemActions } from "./item-menu";
import type { OwnPlan } from "./plan-semesters";
import { useOpenPlan, usePlannerState } from "./planner-context";
import { AddRow } from "./semester-card";
import { usePlanTerms } from "./use-plan-terms";

// Drag a course to another semester (PLAN-02): for a mouse only, and only a shorter way to "Move to another semester" in
// its menu, which does the same for everyone (WCAG 2.5.7). Touch scrolls the page.

const SLOP = 4; // px before a press becomes a drag
const EDGE = 64; // px from the top and bottom of the window where the page starts scrolling

type Held = { id: string; from: string; width: number; left: number; top: number };

/**
 * `itemProps`, `cardProps` and `shortProps` go to `PlanSemesters`; `held` is what is under the pointer, drawn by `draw`. The place it was
 * taken from turns pale, a semester that can take it lights up under the pointer, one that can't says why.
 */
export function useDrag(draw: (id: string) => ReactNode): Pick<OwnPlan, "itemProps" | "cardProps" | "shortProps"> & { held: ReactNode } {
  const { s, info, say, tin } = usePlannerState();
  const { plan } = useOpenPlan();
  const { terms } = usePlanTerms();
  const act = useItemActions();
  const [held, setHeld] = useState<Held | null>(null);
  const [over, setOver] = useState<string | null>(null); // the term under the pointer
  const box = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const startOf = (id: string) => (id === "thesis" ? plan.thesis?.start_term : plan.items.find((i) => i.item_id === id)?.start_term);
  const courseOf = (id: string) => info[plan.items.find((i) => i.item_id === id)?.code ?? ""];
  const nameOf = (id: string) => plan.items.find((i) => i.item_id === id)?.code ?? s.part_thesis;
  /** Where it lands when it is let go over `term`; null when it can't. */
  const landing = (id: string, term: string) => {
    const start = startOf(id);
    return start ? dropTerm(term, start, courseOf(id), terms) : null;
  };

  // The listeners live as long as the press: they need the plan as it is when the course is let go.
  const latest = useRef({ landing, startOf, nameOf, courseOf });
  useEffect(() => {
    latest.current = { landing, startOf, nameOf, courseOf };
  });

  function drop(id: string, term: string | null) {
    const { landing, startOf, nameOf } = latest.current;
    const start = startOf(id);
    if (!start) return; // gone from the plan while it was held
    const to = term && landing(id, term);
    if (!to || to === start) return say(fill(s.putBack, { code: nameOf(id), term: tin(start) }));
    const item = plan.items.find((i) => i.item_id === id);
    if (item) act.move(item, to);
    else act.moveThesis(to);
  }

  function press(e: ReactPointerEvent<HTMLElement>, id: string) {
    if (e.pointerType !== "mouse" || e.button !== 0 || (e.target as Element).closest("button, a")) return;
    const card = e.currentTarget;
    const { pointerId } = e;
    const at = { x: e.clientX, y: e.clientY };
    let [x, y] = [at.x, at.y];
    let lifted = false;
    let term: string | null = null;
    let frame = 0;

    const tick = () => {
      if (y < EDGE) scrollBy(0, -Math.ceil(((EDGE - Math.max(y, 0)) / EDGE) * 18));
      else if (y > innerHeight - EDGE) scrollBy(0, Math.ceil(((Math.min(y, innerHeight) - innerHeight + EDGE) / EDGE) * 18));
      if (box.current) box.current.style.transform = `translate(${x - at.x}px, ${y - at.y}px)`;
      const next = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-term]")?.dataset.term ?? null;
      if (next !== term) setOver((term = next));
      frame = requestAnimationFrame(tick);
    };
    const end = () => {
      cancelAnimationFrame(frame);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", lose);
      removeEventListener("blur", lose);
      removeEventListener("keydown", key, true);
      document.documentElement.style.cursor = document.body.style.userSelect = "";
      stop.current = null;
      setHeld(null);
      setOver(null);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if (!(ev.buttons & 1)) return lose(); // let go outside the window
      [x, y] = [ev.clientX, ev.clientY];
      if (lifted || Math.hypot(x - at.x, y - at.y) <= SLOP) return;
      lifted = true;
      const r = card.getBoundingClientRect();
      getSelection()?.removeAllRanges();
      document.documentElement.style.cursor = "grabbing";
      document.body.style.userSelect = "none";
      setHeld({ id, from: latest.current.startOf(id) ?? "", width: r.width, left: r.left, top: r.top });
      say(fill(s.pickedUp, { code: latest.current.nameOf(id) }));
      frame = requestAnimationFrame(tick);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const was = lifted;
      const to = term;
      end();
      if (was) dropped.current(id, to);
    };
    const lose = () => {
      const was = lifted;
      end();
      if (was) dropped.current(id, null);
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !lifted) return;
      ev.preventDefault();
      ev.stopPropagation();
      lose();
      aimFocus(() => menuOf(id));
    };
    stop.current = end;
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", lose);
    addEventListener("blur", lose);
    addEventListener("keydown", key, true);
  }
  const dropped = useRef(drop);
  useEffect(() => {
    dropped.current = drop;
  });

  const itemProps = (item: Item | "thesis") => {
    const id = item === "thesis" ? item : item.item_id;
    return { onPointerDown: (e: ReactPointerEvent<HTMLLIElement>) => press(e, id), className: "lg:pointer-fine:cursor-grab", ...(held?.id === id ? { look: "left" as const } : {}) };
  };
  const cardProps = (main: string) => {
    const start = held && startOf(held.id);
    if (!start) return {};
    const drop = { look: "drop" as const, add: <AddRow tabIndex={-1}>{s.dropHere}</AddRow> };
    // Its own semester: from January back to the 13 weeks.
    if (semesterOf(start) === semesterOf(main)) return over === main && start !== main && landing(held.id, main) === main ? drop : {};
    const to = landing(held.id, main);
    if (!to) {
      const p = isMain(start) ? period(main) : period(terms.find((t) => !isMain(t) && semesterOf(t) === semesterOf(main)) ?? main);
      return { look: "off" as const, notice: fill(s.note_notOffered, { season: s[`in_${p}`] }) };
    }
    return over && semesterOf(over) === semesterOf(main) ? drop : {};
  };
  /** The three-week period under the pointer, when it is where the course lands. */
  const shortProps = (term: string) => (held && over === term && startOf(held.id) !== term && landing(held.id, term) === term ? { look: "drop" as const } : {});
  return {
    itemProps,
    cardProps,
    shortProps,
    held: held && (
      <div className="pointer-events-none fixed z-50" style={{ left: held.left, top: held.top, width: held.width }}>
        <div ref={box}>
          <ul>{draw(held.id)}</ul>
        </div>
      </div>
    ),
  };
}
