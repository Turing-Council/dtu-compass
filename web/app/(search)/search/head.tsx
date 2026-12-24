"use client";

import { Info, PlusIcon, SlidersHorizontal, X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { chipClass } from "@/components/chip";
import { SortMenu } from "@/components/sort-menu";
import { useLater } from "@/components/use-later";
import { countText, fill } from "@/lib/format";
import { type Chosen, changed, chipsOf, clearChange, sortName } from "@/lib/search-filters";
import { MAX_LIKE, type SearchState, sortChange, sortOf } from "@/lib/search-params";
import type { SearchStrings } from "@/components/search-panel";
import { keepBasket } from "./basket-store";
import { ChangeLink, useLive } from "./live";

const HEADING = "list-title";
const toHeading = () => document.getElementById(HEADING)?.focus({ preventScroll: true });

/** What a screen reader hears when the list changes: that it loads, then how many courses there are and their order. */
export function Announce({ first }: { first?: string }) {
  const { s, sorting, slow, heading, state } = useLive();
  const { key, reversed } = sortOf(state);
  const order = state.like ? s.closestFirst : fill(s.sorted, { order: sortName(key, reversed, sorting.names) });
  return (
    <p role="status" className="sr-only">
      {slow ? s.searching : [first, heading, order].filter(Boolean).join(". ")}
    </p>
  );
}

function OnChip({ chip, focusNext }: { chip: Chosen; focusNext: () => void }) {
  const { s } = useLive();
  return (
    <ChangeLink make={(now) => changed(now, chip.off)} onPress={focusNext} aria-label={fill(s.remove, { what: chip.label })} className={`${chipClass(true)} shrink-0 whitespace-nowrap`}>
      {chip.label}
      <X aria-hidden strokeWidth={1.75} />
    </ChangeLink>
  );
}

/** Chips in a row. After one is taken away the focus goes to the next, or to the title: never nowhere. */
function Chips({ chips, label }: { chips: Chosen[]; label: string }) {
  const list = useRef<HTMLUListElement>(null);
  const next = useRef<number | null>(null);
  const ids = chips.map((c) => c.id).join();
  useEffect(() => {
    if (next.current === null) return;
    const links = list.current?.querySelectorAll<HTMLElement>("a") ?? [];
    const to = links[Math.min(next.current, links.length - 1)];
    next.current = null;
    if (to) to.focus({ preventScroll: true });
    else toHeading();
  }, [ids]);
  return (
    <ul ref={list} aria-label={label} className={chips.length ? "contents" : "hidden"}>
      {chips.map((c, i) => (
        <li key={c.id} className="flex">
          <OnChip chip={c} focusNext={() => (next.current = i)} />
        </li>
      ))}
    </ul>
  );
}

const loadSheet = () => import("./filter-sheet");
function FiltersButton() {
  const { s } = useLive();
  const sheet = useLater(loadSheet);
  return (
    <>
      <button type="button" data-js="" aria-haspopup="dialog" {...sheet.button} className={`${chipClass()} shrink-0 px-3! font-semibold! lg:hidden`}>
        <SlidersHorizontal aria-hidden strokeWidth={1.75} />
        {s.filters}
      </button>
      {sheet.Part && <sheet.Part open={sheet.open} onOpenChange={sheet.setOpen} />}
      {sheet.problem}
    </>
  );
}

/** The order of the list. It changes at once, on the page. */
function SortButton() {
  const { s, sorting, view, change, parts } = useLive();
  const { key, reversed } = sortOf(view);
  return <SortMenu s={sorting} closeLabel={s.close} base={parts.base} sort={key} reversed={reversed} state={view} onPick={(to, turned) => change((now) => changed(now, sortChange(now, to, turned)))} />;
}

const CLEAR = "tactile hit-pad inline-flex shrink-0 items-center rounded-xs text-detail font-semibold whitespace-nowrap text-link hover:underline";

/** The title of the list with the chosen filters and the order (SRCH-07). On a phone the buttons are one row that scrolls sideways, and the count stands under it. */
export function ListHead() {
  const { s, sorting, view, groups, speech, heading, total, slow } = useLive();
  const chips = chipsOf(view, groups, speech);
  return (
    <div className="flex flex-col gap-3 lg:min-h-(--control-md) lg:flex-row lg:items-center lg:gap-0">
      <h1 id={HEADING} tabIndex={-1} className="shrink-0 outline-none max-lg:order-last max-lg:font-sans max-lg:text-detail max-lg:font-normal max-lg:tracking-normal max-lg:text-muted-foreground lg:mr-6 lg:text-section">
        {slow ? s.searching : heading}
      </h1>
      <div className="flex min-w-0 grow items-center gap-2 max-lg:-mx-(--gutter) max-lg:-my-1 max-lg:overflow-x-auto max-lg:px-(--gutter) max-lg:py-1 max-lg:[scrollbar-width:none] lg:flex-wrap">
        <FiltersButton />
        <Chips chips={chips} label={s.chosen} />
        {chips.length > 0 && (
          <ChangeLink make={(now) => changed(now, clearChange(now))} onPress={toHeading} className={`${CLEAR} max-lg:hidden`}>
            {s.clearFilters}
          </ChangeLink>
        )}
        {total > 0 && (
          <div data-js="" className="flex shrink-0 items-center gap-2 whitespace-nowrap lg:hidden">
            <SortButton />
          </div>
        )}
      </div>
      {total > 0 && (
        <div className="ml-4 flex shrink-0 items-center gap-2 self-start whitespace-nowrap text-detail text-muted-foreground max-lg:hidden" data-js="">
          <span aria-hidden>{sorting.by}</span>
          <SortButton />
        </div>
      )}
    </div>
  );
}

const loadWindow = () => import("@/components/command-palette");

/** The title of a list made from courses ("Courses like these", REC-01, REC-08), and the list itself as chips. `filters`: false when there are no courses to filter. */
export function BasketHead({ add, filters }: { add: SearchStrings; filters: boolean }) {
  const { s, view, change, groups, speech, heading, slow, parts } = useLive();
  const like = view.like ?? [];
  const not = view.not ?? [];
  const chips: Chosen[] = [
    ...like.map((code) => ({ id: `like-${code}`, label: fill(s.like, { code }), off: { like: like.filter((c) => c !== code) } })),
    ...not.map((code) => ({ id: `not-${code}`, label: fill(s.not, { code }), off: { not: not.filter((c) => c !== code) } })),
    ...chipsOf(view, groups, speech),
  ];
  const adding = useLater(loadWindow);
  const full = like.length >= MAX_LIKE;
  // The list stays in this browser, for the search window and the next visit (REC-07).
  const codes = like.join();
  useEffect(() => {
    if (codes) keepBasket(codes.split(","));
  }, [codes]);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-0.5">
        <h1 id={HEADING} tabIndex={-1} className="text-card-title outline-none lg:text-section">
          {slow ? s.searching : heading}
        </h1>
        <p className="text-detail text-muted-foreground">{s.closestFirst}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {filters && <FiltersButton />}
        <Chips chips={chips} label={s.list} />
        <button type="button" data-js="" disabled={full} title={full ? s.full : undefined} aria-haspopup="dialog" {...adding.button} className={`${chipClass()} gap-2! px-4! font-semibold!`}>
          <PlusIcon aria-hidden strokeWidth={1.75} className="size-5!" />
          {s.add}
        </button>
        <ChangeLink make={(): SearchState => ({})} onPress={() => keepBasket([])} then={toHeading} className={`${CLEAR} px-1`}>
          {s.clear}
        </ChangeLink>
      </div>
      {adding.Part && (
        <adding.Part
          open={adding.open}
          onOpenChange={adding.setOpen}
          origin={null}
          prefix={parts.base}
          s={add}
          pick={{ has: like, onPick: (code) => change((now) => changed(now, { like: [...(now.like ?? []), code], not: (now.not ?? []).filter((c) => c !== code) })) }}
        />
      )}
      {adding.problem}
    </div>
  );
}

/** A grey line with one action, over or under the cards. On a phone the action stands under the words. */
export function NoteBar({ children, action }: { children: ReactNode; action: ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl bg-muted px-4 py-3.5 text-detail">
      <Info aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col lg:flex-row lg:items-center lg:justify-between lg:gap-5">
        <p className="font-semibold">{children}</p>
        <div className="flex items-center max-lg:mt-2 max-lg:-mb-3 max-lg:min-h-11">{action}</div>
      </div>
    </div>
  );
}
export const BAR_ACTION = "hit-pad rounded-xs text-detail font-semibold text-link hover:underline disabled:opacity-60";

/** "1 course hidden": the way back for "Not this", also after the message with Undo has gone. */
export function HiddenBar() {
  const { s, state, parts } = useLive();
  const n = state.not?.length ?? 0;
  if (n === 0) return null;
  return (
    <NoteBar
      action={
        <ChangeLink make={(now) => changed(now, { not: [] })} then={toHeading} className={BAR_ACTION}>
          {n === 1 ? s.showIt : s.showThem}
        </ChangeLink>
      }
    >
      {countText(n, s.hidden, parts.tag)}
    </NoteBar>
  );
}

/** A way out of filters that leave nothing: takes `off` away. */
export function OffLink({ off, className, children }: { off: SearchState; className: string; children: ReactNode }) {
  return (
    <ChangeLink make={(now) => changed(now, off)} then={toHeading} className={className}>
      {children}
    </ChangeLink>
  );
}
