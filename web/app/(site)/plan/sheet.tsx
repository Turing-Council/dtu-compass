"use client";

import { ChevronDown } from "lucide-react";
import { Drawer } from "@base-ui/react/drawer";
import { useRef, useState } from "react";
import { sheetFocus } from "@/components/plan/card-motion";
import { type Target } from "@/components/plan/use-board";
import { isMain, type Item } from "@/lib/plan";
import { fill } from "@/lib/plan-text";
import { moveTargets, offeredIn, sheetTerms } from "@/lib/plan-view";
import { BTN } from "./shared";
import { Ctx, moveItem } from "./board-context";
import { ItemActions } from "./item-card";

/**
 * Phones: a card's actions in a bottom sheet (Base UI Drawer, a Dialog: focus stays inside, Escape and the backdrop close it,
 * focus goes back to the card). "Move to…" is one step: tap a term (WCAG 2.5.7, no dragging). After a move or a
 * removal the sheet closes and focus goes to the moved card or the term it left (UX-01).
 */
export function Sheet({ ctx, at, onClose }: { ctx: Ctx; at: { item: string; term: string } | null; onClose: () => void }) {
  const { s, plan, info, tn, terms } = ctx;
  const after = useRef<Target | null>(null);
  const live = at ? plan.items.find((i) => i.item_id === at.item) : undefined;
  // The last card shown stays in the sheet until its exit has finished, so the content doesn't vanish as it slides away.
  const [kept, setKept] = useState<{ at: { item: string; term: string }; item: Item } | null>(null);
  const [showMore, setShowMore] = useState(false);
  if (at && live && (kept?.at !== at || kept.item !== live)) {
    if (kept?.at !== at) setShowMore(false);
    setKept({ at, item: live });
  }
  const item = kept?.item;
  const c = item && info[item.code];
  function finalFocus() {
    const t = after.current;
    after.current = null;
    return sheetFocus(t, isMain(t?.term ?? ""));
  }
  const all = item ? moveTargets(item.start_term, terms) : [];
  // The term before, its own and the next two in reach; the rest behind "More terms", in time order around them (T9).
  const { earlier, near, later } = sheetTerms(all, item?.start_term ?? "");
  const row = (t: string) =>
    item && (
      <li key={t}>
        <button
          type="button"
          disabled={t === item.start_term}
          aria-current={t === item.start_term ? "true" : undefined}
          onClick={() => {
            after.current = { item: item.item_id };
            ctx.reveal(t);
            moveItem(ctx, item, t);
            onClose();
          }}
          className="tactile-card flex min-h-11 w-full items-center justify-between gap-3 border-b px-1 text-left select-none disabled:font-semibold"
        >
          {tn(t)}
          <span className="text-caption font-normal text-muted-foreground">{t === item.start_term ? s.current : offeredIn(c, t) ? "" : s.notOffered}</span>
        </button>
      </li>
    );
  // Base UI Drawer: a Dialog that also closes on a downward swipe; dragged up, it resists (rubber band), and on release
  // it settles or leaves at the swipe's speed. Reduced motion: it fades instead of sliding; the finger still moves it.
  return (
    <Drawer.Root open={!!(at && live)} onOpenChange={(o) => !o && onClose()} onOpenChangeComplete={(o) => !o && setKept(null)}>
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-50 bg-background/70 opacity-[calc(1-var(--drawer-swipe-progress,0))] transition-opacity duration-200 ease-out data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:opacity-0 data-swiping:duration-0" />
        <Drawer.Viewport className="fixed inset-0 z-50">
          <Drawer.Popup
            finalFocus={finalFocus}
            className="fixed inset-x-0 bottom-0 flex max-h-[85dvh] translate-y-[var(--drawer-swipe-movement-y,0px)] flex-col rounded-t-lg border-t border-border-strong bg-popover text-popover-foreground shadow-[0_-1px_2px_var(--shadow-ink-1),0_-8px_24px_var(--shadow-ink-2)] transition-[translate,opacity] duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:translate-y-full data-ending-style:duration-150 data-starting-style:translate-y-full data-swiping:duration-0 data-swiping:select-none motion-reduce:data-ending-style:translate-y-0 motion-reduce:data-ending-style:opacity-0 motion-reduce:data-starting-style:translate-y-0 motion-reduce:data-starting-style:opacity-0"
          >
            {/* The grab handle: says the sheet can be swiped away. */}
            <span aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border-strong" />
            {item && kept && (
              <div className="edge-fade-y flex flex-col gap-4 overflow-y-auto px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
                <div className="flex items-start gap-3">
                  <Drawer.Title className="min-w-0 flex-1">
                    <span className="label-mono block">{item.code}</span>
                    <span className="mt-1 block font-semibold [overflow-wrap:anywhere]">{c?.title ?? item.code}</span>
                  </Drawer.Title>
                  <Drawer.Close className={BTN}>{s.close}</Drawer.Close>
                </div>
                <section aria-label={s.moveTo}>
                  <h3 className="label-mono text-muted-foreground">{s.moveTo}</h3>
                  <p className="mt-1 text-caption font-normal text-muted-foreground">{s.moveHint}</p>
                  {/* A button, not <details>: the drawer's touch handling kept a summary tap from toggling it. */}
                  <ul className="mt-2 flex flex-col">{(showMore ? [...earlier, ...near, ...later] : near).map(row)}</ul>
                  {earlier.length + later.length > 0 && (
                    <button
                      type="button"
                      aria-expanded={showMore}
                      onClick={() => setShowMore(!showMore)}
                      className="tactile-card flex min-h-11 w-full items-center justify-between gap-3 border-b px-1 text-left text-caption text-link select-none"
                    >
                      <span className="tabular-nums">{fill(s.moreTerms, { n: earlier.length + later.length })}</span>
                      <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground transition-[rotate,translate] duration-150 ${showMore ? "-translate-y-px rotate-180" : "translate-y-px"}`} />
                    </button>
                  )}
                </section>
                <div className="flex flex-col gap-2">
                  <ItemActions
                    ctx={ctx}
                    item={item}
                    onRemove={() => {
                      after.current = { term: kept.at.term };
                      onClose();
                    }}
                  />
                </div>
              </div>
            )}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
