"use client";

import { Plus } from "lucide-react";
import { type MouseEvent, useId, useState } from "react";
import { startMove } from "@/components/motion/move";
import { MoveTransition } from "@/components/motion/view-transition";
import { useCardArrival } from "@/components/plan/card-motion";
import { GRADES, type Item, type Status, STATUSES } from "@/lib/plan";
import { gradeChange, keepChange, removeChange, statusChange } from "@/lib/plan-changes";
import { ectsText, fill, gradeText, issueText } from "@/lib/plan-text";
import { cardFacts, moveTargets, offeredIn } from "@/lib/plan-view";
import { BTN, PHONE, SELECT } from "./shared";
import { Ctx, DOT, apply, moveItem } from "./board-context";
import { Marker } from "./checks";

/**
 * One course in a term: status, ECTS share, issues. Opens to "Move to…" (pick a term, then Move: no dragging
 * needed, WCAG 2.5.7), status, grade and remove. Focus follows the card after a move (UX-01).
 */
export function ItemCard({ ctx, item, term }: { ctx: Ctx; item: Item; term: string }) {
  const { s, locale, info, tn, aim, claim, issuesFor, terms, readOnly } = ctx;
  const [open, setOpen] = useState(false);
  // Opened by a pointer: the actions fade in. From the keyboard they just appear (DESIGN.md § Motion).
  const [fade, setFade] = useState(false);
  const [to, setTo] = useState(item.start_term);
  const id = useId();
  const c = info[item.code];
  const { spanned, part: k, share, whole, slots, issues: problems, clash, clashSlot, worst } = cardFacts(item, term, info, issuesFor(item.item_id));
  const offered = (t: string) => offeredIn(c, t);
  const { card: self, button } = useCardArrival({ id: item.item_id, first: k === 0, claim, isNew: ctx.isNew });

  function move() {
    if (to === item.start_term) return;
    aim({ item: item.item_id, glide: true });
    // The card glides to its new term (T2): a synchronous update inside a `move` view transition.
    startMove(() => moveItem(ctx, item, to));
  }

  const card = (
    <li
      ref={self}
      data-card={item.item_id}
      data-focus={open ? "" : undefined}
      className={`relative rounded-lg border bg-glass p-3 transition-[color,background-color,border-color,opacity,box-shadow] duration-150 data-dragged:z-20 data-dragged:bg-popover data-dragged:shadow-float ${readOnly ? "" : "hover:bg-glass-hover"} ${clash ? "border-warning" : worst === "error" ? "border-destructive" : ""} ${item.suggested ? "border-dashed border-foreground/50" : ""}`}
    >
      <span data-ring aria-hidden className="pointer-events-none absolute -inset-px rounded-lg opacity-0 ring-2 ring-chart-bar" />
      {/* A clash: an orange edge plus "Clash · slot" in words, never colour alone (UX-01). The example is read-only: a div. */}
      <Wrap
        ref={button}
        {...(readOnly
          ? {}
          : {
              type: "button" as const,
              "aria-expanded": open,
              "aria-controls": id,
              onClick: (e: MouseEvent) => {
                // Phones: the actions open in a bottom sheet; wider screens expand the card (no layout change there).
                if (matchMedia(PHONE).matches) return ctx.openSheet(item.item_id, term);
                setTo(item.start_term);
                setFade(e.detail > 0);
                setOpen(!open);
              },
            })}
        data-item={k === 0 ? item.item_id : undefined}
        className={`flex w-full min-w-0 items-start gap-2 rounded-sm text-left ${readOnly ? "" : "tactile-card"}`}
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2">
            {/* The name is the visible text, led by the verb (WCAG 2.5.3: a voice user says what they see). */}
            {!readOnly && <span className="sr-only">{s.edit} </span>}
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${DOT[item.status]}`} />
            <span className="label-mono">{item.code}</span>
            {/* The programme category (PLAN-13) as a mono tag, never a colour: the dot is the status. */}
            {s[`prog_tag_${ctx.category[item.item_id]}`] && (
              <span className="label-mono rounded-sm border px-1.5 text-muted-foreground" title={s[`prog_${ctx.category[item.item_id]}`]}>
                <span aria-hidden>{s[`prog_tag_${ctx.category[item.item_id]}`]}</span>
                <span className="sr-only">{s[`prog_${ctx.category[item.item_id]}`]}</span>
              </span>
            )}
          </span>
          {c?.title && <span className="mt-1.5 line-clamp-2 block font-medium leading-snug [overflow-wrap:anywhere]">{c.title}</span>}
          {(share != null || slots.length > 0) && (
            <span className="mt-2 flex flex-wrap items-center gap-1.5">
              {share != null && (
                <span className="label-mono rounded-sm bg-secondary px-2 py-0.5 tabular-nums text-secondary-foreground">
                  {spanned.length > 1 ? fill(s.shareOf, { n: ectsText(share, locale), total: ectsText(whole, locale) }) : fill(s.ects, { n: ectsText(share, locale) })}
                </span>
              )}
              {slots.length > 0 && <span className="label-mono ml-auto rounded-sm border px-2 py-0.5">{slots.slice(0, 3).join(" ")}</span>}
            </span>
          )}
          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption font-normal text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              {s[item.status]}
              {item.status === "passed" && item.grade != null && ` · ${item.grade}`}
            </span>
            {item.suggested && <span>{s.suggested}</span>}
            {spanned.length > 1 && k > 0 && <span>{fill(s.continuesFrom, { term: tn(spanned[0]) })}</span>}
            {spanned.length > 1 && k < spanned.length - 1 && <span>{fill(s.continuesIn, { term: tn(spanned[k + 1]) })}</span>}
            {worst && (
              <span className={`inline-flex items-start gap-1.5 font-medium text-foreground ${clash ? "w-full border-t pt-2" : "basis-full"}`}>
                <Marker severity={clash ? "warning" : worst} />
                {clash ? `${s.clash}${clashSlot ? ` · ${clashSlot}` : ""}` : <span className="line-clamp-2">{issueText(s, locale, tn, problems[0])}<span className="tabular-nums">{problems.length > 1 && ` (+${problems.length - 1})`}</span></span>}
              </span>
            )}
          </span>
        </span>
        {/* One plus that turns 45° into a close mark (T3). */}
        {!readOnly && <Plus aria-hidden className={`mt-0.5 size-4 shrink-0 text-muted-foreground transition-[rotate] duration-200 ${open ? "rotate-45" : ""}`} />}
      </Wrap>
      {open && (
        // A content fade only: the card's height snaps (the planner motion doc rejected animating it).
        <div id={id} className={`mt-2 flex flex-col gap-2 border-t pt-2 ${fade ? "animate-in duration-150 ease-out fade-in-0 slide-in-from-top-1" : ""}`}>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center justify-between gap-2 text-caption">
              {s.moveTo}
              <select className={`${SELECT} min-w-0 flex-1`} value={to} onChange={(e) => setTo(e.target.value)}>
                {moveTargets(item.start_term, terms).map((t) => (
                  <option key={t} value={t}>
                    {tn(t)}
                    {offered(t) ? "" : ` (${s.notOffered})`}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className={`${BTN} h-9 pointer-coarse:min-h-11`} onClick={move} disabled={to === item.start_term}>
              {s.move}
            </button>
          </div>
          <ItemActions ctx={ctx} item={item} onRemove={() => aim({ term })} />
        </div>
      )}
    </li>
  );
  // Only the card's first part glides: a multi-term course's later parts just follow.
  return k === 0 ? <MoveTransition id={item.item_id}>{card}</MoveTransition> : card;
}

/** A card is a button that opens its actions, or (the read-only example) a plain div. */
const Wrap = ({ ref, ...props }: React.ComponentProps<"button"> & { ref?: React.Ref<HTMLButtonElement> }) =>
  props.type ? <button ref={ref} {...props} /> : <div {...(props as React.ComponentProps<"div">)} />;

/** Status, the private grade, Keep and Remove: inline on wide screens, in the bottom sheet on phones. */
export function ItemActions({ ctx, item, onRemove }: { ctx: Ctx; item: Item; onRemove: () => void }) {
  const { s } = ctx;
  const row = "flex items-center justify-between gap-2 text-caption max-md:min-h-11 max-md:text-body";
  return (
    <>
      <label className={row}>
        {s.status}
        <select className={SELECT} value={item.status} onChange={(e) => apply(ctx, statusChange(s, item, e.target.value as Status))}>
          {STATUSES.map((st) => (
            <option key={st} value={st}>
              {s[st]}
            </option>
          ))}
        </select>
      </label>
      {item.status === "passed" && (
        <label className={row}>
          {s.grade}
          <select
            className={SELECT}
            value={item.grade ?? ""}
            onChange={(e) => apply(ctx, gradeChange(s, item, e.target.value === "" ? null : Number(e.target.value)))}
          >
            <option value="">{s.noGrade}</option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {gradeText(g)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        {item.suggested && (
          <button type="button" className={`${BTN} h-8 pointer-coarse:min-h-11`} onClick={() => apply(ctx, keepChange(s, item))}>
            {s.keep}
          </button>
        )}
        <button
          type="button"
          className={`${BTN} h-8 pointer-coarse:min-h-11`}
          onClick={() => {
            onRemove();
            apply(ctx, removeChange(s, item));
          }}
        >
          {fill(s.remove, { code: item.code })}
        </button>
      </div>
    </>
  );
}
