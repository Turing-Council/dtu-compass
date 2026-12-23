"use client";

import { useEffect, useRef, useState } from "react";
import { type Item, termAt } from "@/lib/plan";
import { pastSemesters } from "@/lib/plan-view";

/** Where keyboard focus goes after the next render: a moved card (`glide`: it moved in a view transition), or the term a card was removed from. */
export type Target = { item?: string; term?: string; glide?: boolean };

/** UX-01: an action `aim`s focus, and the card or term that is drawn next `claim`s it, once. */
export function useBoardFocus() {
  const focus = useRef<Target | null>(null);
  const aim = (t: Target) => {
    focus.current = t;
  };
  const claim = (t: Target) => {
    const hit = focus.current;
    if (!hit || hit.item !== t.item || hit.term !== t.term) return null;
    focus.current = null;
    return hit;
  };
  return { aim, claim };
}

/**
 * Whether a card was not on this plan's board at the last render: it was just added (or brought back by undo). Cards
 * read it in a layout effect, before the board records this render's ids; false on first render and after switching plans.
 */
export function useNewCards(planId: string, items: Item[]) {
  const seen = useRef<{ plan: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    seen.current = { plan: planId, ids: new Set(items.map((i) => i.item_id)) };
  });
  return (id: string) => seen.current?.plan === planId && !seen.current.ids.has(id);
}

/**
 * Phones: a semester folds to one line, and the ones already over start folded. `folded` holds their keys (first term),
 * `reveal` unfolds the semester that holds a term, so what is focused next is on screen.
 */
export function useFoldedSemesters(semesters: string[][]) {
  const [folded, setFolded] = useState(() => new Set(pastSemesters(semesters, termAt(new Date()))));
  const fold = (key: string, to: boolean) =>
    setFolded((f) => {
      const next = new Set(f);
      if (to) next.add(key);
      else next.delete(key);
      return next;
    });
  const reveal = (term: string) => {
    const g = semesters.find((x) => x.includes(term));
    if (g) fold(g[0], false);
  };
  return { folded, fold, reveal };
}
