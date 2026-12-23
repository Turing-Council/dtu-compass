"use client";

import type { PointerEvent as ReactPointerEvent } from "react";
import { startMove } from "@/components/motion/move";
import type { Item, Plan } from "@/lib/plan";
import { fill, type S } from "@/lib/plan-text";
import { dragCard } from "./drag";
import type { Target } from "./use-board";

/**
 * A mouse drags a card to another term (PLAN-02): the onPointerDown of the element that holds the `[data-term]`s (see
 * ./drag.ts for the markup it needs). `move` is the same move as "Move to…"; the card glides there and takes focus.
 */
export function useCardDrag({ s, plan, tn, say, aim, move }: { s: S; plan: Plan; tn: (t: string) => string; say: (msg: string) => void; aim: (t: Target) => void; move: (item: Item, to: string) => void }) {
  // A card gone from the plan mid-drag (undo) does nothing: no announcement, and no empty edit that would clear redo.
  const byId = (id: string) => plan.items.find((i) => i.item_id === id);
  const hooks = {
    lift: (id: string) => {
      const i = byId(id);
      if (i) say(fill(s.dragLifted, { code: i.code }));
    },
    drop: (id: string, term: string) => {
      const i = byId(id);
      if (!i) return;
      aim({ item: id, glide: true });
      startMove(() => move(i, term));
    },
    cancel: (id: string) => {
      const i = byId(id);
      if (i) say(fill(s.dragCancelled, { code: i.code, term: tn(i.start_term) }));
    },
  };
  return (e: ReactPointerEvent<HTMLElement>) => dragCard(e, hooks);
}
