"use client";

import { Cloud, HardDrive } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { HoldButton } from "@/components/motion/hold-button";
import { ProgressButton } from "@/components/motion/progress-button";
import { downloadPlan, usePlanLink } from "@/components/plan/use-share";
import { useTitle } from "@/components/plan/use-title";
import { buttonVariants } from "@/components/ui/button-variants";
import { canRedo, canUndo, type LocalPlan, type Plan, planChoices, redo, restore, undo } from "@/lib/plan";
import { ProgrammeFields } from "./programme";
import type { Programme } from "@/lib/programme";
import { type Check, verdicts } from "@/lib/plan-checks";
import { programmeChange, targetChange, targetOptions } from "@/lib/plan-changes";
import { fill, plural, type S } from "@/lib/plan-text";
import { type Info, summary } from "@/lib/plan-view";
import { BTN, FIELD, SELECT } from "./shared";
import { Dial, Verdict } from "./dial";

/** Plan name and undo/redo/history always; switcher, settings and export under "Plan options" on phones. */
export function Toolbar({
  s,
  active,
  plan,
  prefix,
  claimTitle,
  onDeleteLocal,
  setActive,
  edit,
  onNew,
  full,
  choices,
  pick,
  account,
  info,
  check,
  locale,
  programmes,
}: {
  s: S;
  active: LocalPlan;
  plan: Plan;
  prefix: string;
  claimTitle: () => boolean;
  /** Deletes the open local plan. */
  onDeleteLocal: () => void;
  setActive: (fn: (p: LocalPlan) => LocalPlan) => void;
  edit: (fn: (p: Plan) => Plan, label: string) => void;
  onNew: () => void;
  full: boolean;
  choices: ReturnType<typeof planChoices>;
  pick: (key: string) => void;
  /** The open plan is an account plan (not saved in this browser). */
  account: { saving: boolean; onDelete: () => Promise<unknown> } | null;
  info: Info;
  check: Check;
  locale: "en" | "da";
  programmes: Programme[];
}) {
  const { title, setTitle, rename } = useTitle(plan, active, edit);
  const { link, busy: linkBusy, done: linkDone, copy: copyLink } = usePlanLink(s, plan, active, prefix);
  const [options, setOptions] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => {
    if (claimTitle()) heading.current?.focus(); // a new plan was just added: start from its name
  }, [active.id, claimTitle]);

  /**
   * "Hold to delete plan" (T12) confirmed: the menu closes and focus goes to the next plan's name, or the start card's
   * heading. Never a field: a held Enter's key repeat would land in it (and submit "Start blank").
   */
  async function remove() {
    document.getElementById(`${id}-more`)?.hidePopover();
    const refocus = () => requestAnimationFrame(() => (heading.current?.isConnected ? heading.current : document.getElementById("start-h"))?.focus());
    if (account) {
      await account.onDelete(); // the next plan (or the start card) is on screen only once the account has answered
      return refocus();
    }
    refocus();
    onDeleteLocal();
  }

  const versions = active.versions;
  const picked = account ? `acct:${active.id}` : active.id;
  const { total, goal, semesters } = summary(plan, active, info, check.result);
  const { clashes, prereqs } = verdicts(check.result?.issues ?? []);
  return (
    <div className="glass flex flex-col gap-5 rounded-lg border p-5 max-md:gap-3 max-md:p-4 md:p-8">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4 max-md:gap-x-4 max-md:gap-y-3">
        <Dial s={s} total={total} goal={goal} per={plan.ects_target} semesters={semesters} locale={locale} />
        <div className="mr-auto min-w-0 flex-1 basis-60 max-md:basis-40">
          <p className="label-mono text-muted-foreground max-md:hidden">{s.timeline}</p>
          <h2 ref={heading} tabIndex={-1} className="mt-2 min-w-0 text-h2 outline-none [overflow-wrap:anywhere] max-md:mt-0 max-md:text-[1.375rem] max-md:leading-tight md:text-h1">
            {plan.title || s.untitled}
          </h2>
          {/* The check's verdict in words, an icon of its own shape beside it (never colour alone). */}
          {check.result && (
            <ul className="mt-4 grid divide-y rounded-md border text-caption font-normal sm:w-fit sm:grid-cols-2 sm:divide-x sm:divide-y-0 max-md:mt-3">
              <Verdict warn={prereqs > 0}>{prereqs ? plural(s, "prereqs", prereqs) : s.prereqsOk}</Verdict>
              <Verdict warn={clashes > 0}>{clashes ? plural(s, "clashes", clashes) : s.noClashes}</Verdict>
            </ul>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={`${BTN} max-md:hidden`} onClick={() => setActive(undo)} disabled={!canUndo(active)} aria-keyshortcuts="Control+Z Meta+Z">
            <span aria-hidden className="-translate-y-px">↶</span> {s.undo}
          </button>
          <button type="button" className={`${BTN} max-md:hidden`} onClick={() => setActive(redo)} disabled={!canRedo(active)} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z">
            <span aria-hidden className="-translate-y-px">↷</span> {s.redo}
          </button>
          <button type="button" className={BTN} popoverTarget={`${id}-history`} aria-haspopup="dialog" onClick={instant}>
            {s.history}
          </button>
          <button type="button" className={`${BTN} lg:hidden`} aria-expanded={options} aria-controls={`${id}-options`} onClick={() => setOptions(!options)}>
            {s.planOptions} <span aria-hidden>{options ? "−" : "+"}</span>
          </button>
        </div>
      </div>
      {/* A native popover: Escape and a click outside close it. Anchored under its trigger and growing from it (T17). */}
      <div id={`${id}-history`} popover="auto" className={`${MENU} w-[min(26rem,calc(100vw-2rem))]`}>
        <p className="label-mono px-2 py-1 text-muted-foreground">{s.history}</p>
        {/* The list scrolls, not the menu: its edge fade (T28) must not fade the menu's own surface. */}
        <ol className="edge-fade-y flex max-h-[min(60vh,32rem)] flex-col gap-px overflow-y-auto">
          {versions
            .map((v, i) => [v, i] as const)
            .reverse()
            .map(([v, i]) => (
              // Concentric with the popover (T23): its radius minus its padding.
              <li key={i} className={`flex min-h-11 items-center gap-3 rounded-inner px-2 py-1 [--pad:--spacing(2)] ${i === active.cursor ? "bg-muted" : ""}`}>
                <span className="min-w-0 flex-1 text-caption font-normal">
                  <span className="label-mono mr-2 tabular-nums">{fill(s.version, { n: i + 1 })}</span>
                  <span className="[overflow-wrap:anywhere]">{v.label}</span>
                </span>
                {i === active.cursor ? (
                  <span className="label-mono text-muted-foreground">{s.current}</span>
                ) : (
                  <button type="button" className={BTN} onClick={() => setActive((p) => restore(p, i, fill(s.restored, { n: i + 1 }), Date.now()))}>
                    {s.restore}
                  </button>
                )}
              </li>
            ))}
        </ol>
      </div>
      <div id={`${id}-options`} className={`${options ? "flex" : "hidden"} flex-col gap-4 lg:flex`}>
        <div className="flex flex-wrap items-end gap-3">
          {choices.length > 1 && (
            <label className="flex min-w-0 flex-col gap-1">
              <span className="label-mono text-muted-foreground">{s.plans}</span>
              <select className={`${SELECT} h-11 max-w-64`} value={picked} title={plan.title || s.untitled} onChange={(e) => pick(e.target.value)}>
                {(choices.some((c) => c.account) ? [false, true] : [null]).map((acct) => {
                  const options = choices
                    .filter((c) => acct === null || c.account === acct)
                    .map((c) => {
                      const title = (c.key === picked ? plan.title : c.title) || s.untitled; // a rename shows before the list is read again
                      return (
                        <option key={c.key} value={c.key} title={title}>
                          {title}
                        </option>
                      );
                    });
                  // Grouped by where the plans live only once the account has some.
                  if (acct === null) return options;
                  return (
                    options.length > 0 && (
                      <optgroup key={String(acct)} label={acct ? s.inAccount : s.inBrowser}>
                        {options}
                      </optgroup>
                    )
                  );
                })}
              </select>
            </label>
          )}
          <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
            <span className="label-mono text-muted-foreground">{s.planTitle}</span>
            <input
              className={FIELD}
              value={title}
              maxLength={120}
              placeholder={s.untitled}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={rename}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          </label>
          <label className="flex w-40 flex-col gap-1">
            <span className="label-mono text-muted-foreground">{s.target}</span>
            <select className={`${SELECT} h-11`} value={plan.ects_target} onChange={(e) => {
              const change = targetChange(Number(e.target.value));
              edit(change.edit, change.label);
            }}>
              {targetOptions(plan.ects_target, !!account).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {programmes.length > 0 && (
            <ProgrammeFields
              row
              s={s}
              programmes={programmes}
              programme={plan.programme ?? null}
              start={plan.start_term}
              onChange={(v) => {
                const change = programmeChange(s, programmes, plan, v);
                edit(change.edit, change.label);
              }}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Phones: Undo is in the sticky bar, Redo here (one toolbar row). */}
          <button type="button" className={`${BTN} md:hidden`} onClick={() => setActive(redo)} disabled={!canRedo(active)}>
            <span aria-hidden className="-translate-y-px">↷</span> {s.redo}
          </button>
          <ProgressButton tone="secondary" pending={linkBusy} done={linkDone} pendingLabel={s.linkMaking} doneLabel={s.linkCopied} className="h-9 px-3.5 max-md:min-h-11 pointer-coarse:min-h-11" onClick={copyLink}>
            {s.copyLink}
          </ProgressButton>
          <button type="button" className={BTN} onClick={() => downloadPlan(plan)}>
            {s.download}
          </button>
          <span className="flex-1" />
          <button type="button" className={BTN} onClick={onNew} disabled={full} title={full ? s.full : undefined}>
            + {s.newPlan}
          </button>
          {/* Hick (T9): the rare, destructive action waits in a menu of its own. */}
          <button type="button" className={BTN} popoverTarget={`${id}-more`} aria-haspopup="dialog" onClick={instant}>
            {s.more}
          </button>
          <div id={`${id}-more`} popover="auto" className={`${MENU} w-max max-w-[calc(100vw-2rem)]`}>
            <div className="flex flex-col items-stretch gap-2">
              <HoldButton
                key={active.id} // a fresh button per plan: never still drawn "done" for the next one
                className={`${buttonVariants({ variant: "destructive" })} h-9 max-md:min-h-11 pointer-coarse:min-h-11`}
                onConfirm={() => void remove()}
                strings={{
                  label: s.holdDelete,
                  hint: fill(account ? s.deleteAccountConfirm : s.deleteConfirm, { title: plan.title || s.untitled }),
                  holding: s.holding,
                  cancelled: s.holdCancelled,
                  armed: s.pressAgain,
                  done: account ? s.deleting : s.deleted, // an account plan is gone only once delete_plan answers
                }}
              />
            </div>
          </div>
        </div>
        <div aria-live="polite" className="empty:hidden">
          {link && (
            <div className="flex flex-col gap-2">
              <p className="text-caption font-normal">{link.msg}</p>
              {link.url && (
                <label className="flex flex-col gap-1">
                  <span className="sr-only">{s.linkLabel}</span>
                  <input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} className={`${FIELD} h-9 font-mono text-caption`} />
                </label>
              )}
            </div>
          )}
        </div>
        <p className="text-caption font-normal text-muted-foreground">{s.noGrades}</p>
      </div>
      {/* PLAN-01: said once a plan exists, every visit. */}
      {/* The card's footer: where the plan lives. */}
      <p aria-live="polite" className="-mx-5 -mb-5 flex items-start gap-3 rounded-b-lg border-t bg-muted/40 px-5 py-3 text-caption font-normal text-muted-foreground max-md:-mx-4 max-md:-mb-4 max-md:px-4 md:-mx-8 md:-mb-8 md:px-8">
        {account ? <Cloud aria-hidden className="mt-0.5 size-4 shrink-0 text-success" /> : <HardDrive aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />}
        <span>{account ? (account.saving ? s.acctSaving : s.savedAccount) : s.saved}</span>
      </p>
    </div>
  );
}

export const LINK_BTN = "inline-flex min-h-9 items-center px-1 text-caption text-link underline underline-offset-4 tactile hover:no-underline max-md:min-h-11 pointer-coarse:min-h-11";

/**
 * The toolbar's menus (History, More): `.info-popover` (globals.css) anchors them under their trigger where CSS anchor
 * positioning exists, growing from the trigger's corner (T17); they open towards the left, as their triggers sit at the
 * right. A floating surface, so the layered float shadow (T25).
 */
const MENU = "info-popover origin-top-right rounded-lg border bg-popover p-2 text-popover-foreground shadow-float [position-area:bottom_span-left] data-instant:transition-none";

/** A menu opened from the keyboard appears at once (DESIGN.md: keyboard-opened UI doesn't animate); `detail` 0: no pointer. */
const instant = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.popoverTargetElement?.toggleAttribute("data-instant", e.detail === 0);
