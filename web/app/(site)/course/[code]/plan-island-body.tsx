"use client";

import { PlusIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { fill, SELECT, termName } from "@/app/(site)/plan/shared";
import { ConfirmCheck } from "@/components/motion/confirm-check";
import { IconSwap } from "@/components/motion/icon-swap";
import { useConfirm } from "@/components/motion/use-confirm";
import { buttonVariants } from "@/components/ui/button-variants";
import { PlanSkeleton } from "./plan-island"; // intentional cycle: plan-island only imports this file lazily (dynamic)
import { addCourse, addTerms, current, defaultStart, KEY, loadStore, MAX_PLANS, parseStore, period, saveStore, type Store } from "@/lib/plan";

const CODE = /^[A-Z0-9]{1,10}$/;

/**
 * The course page's plan island: "Add to plan" (pick a plan and a term, default the next term the course is
 * offered in) and the ✓ marks on prerequisite and unlock chips, drawn with CSS on the chips' `data-plan-chip`
 * attribute so the server-rendered chips are never touched.
 */
export default function PlanIslandBody({ code, periods, s, locale }: { code: string; periods: string[]; s: Record<string, string>; locale: "en" | "da" }) {
  const [store, setStore] = useState<Store | null | undefined>(undefined); // undefined: not read yet; null: unreadable
  const [open, setOpen] = useState(false);
  const [planId, setPlanId] = useState("new");
  const [term, setTerm] = useState("");
  const [done, setDone] = useState<{ title: string; created: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [newer, setNewer] = useState(false); // plans saved by a newer planner: never written from here
  const [pop, setPop] = useState(false); // the picker grows out of the button when opened by a pointer, not by keyboard (T17)
  const [added, confirmAdded] = useConfirm(); // T1: the button itself says "Added" with a drawn check for 1.5 s
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();
  const prefix = locale === "da" ? "/da" : "";

  useEffect(() => {
    const { store: loaded, newer: fromNewer } = loadStore(localStorage);
    setStore(loaded); // eslint-disable-line react-hooks/set-state-in-effect
    setNewer(fromNewer);
    setPlanId(loaded.active ?? "new");
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      const next = parseStore(e.newValue);
      // Something this page can't fully read (a newer planner in another tab): take nothing, write nothing.
      if (next.unreadable || next.dropped) setStore(null);
      else setStore(next.store);
    };
    addEventListener("storage", onStorage);
    return () => removeEventListener("storage", onStorage);
  }, []);

  // The next eight terms; the ones the course is offered in first (all of them if its periods aren't known).
  const start = defaultStart(new Date());
  const all = Array.from({ length: 12 }, (_, n) => addTerms(start, n)).filter((t) => !/(jul|aug)$/.test(t) || periods.includes(period(t)));
  const offered = periods.length ? all.filter((t) => periods.includes(period(t))) : all.filter((t) => /(autumn|spring)$/.test(t));
  const choice = term || offered[0] || all[0];

  if (store === undefined) return <PlanSkeleton />;
  if (!store) return null;
  const active = store.plans.find((p) => p.id === store.active);
  const mine = active ? current(active).items.filter((i) => i.status !== "failed" && CODE.test(i.code)) : [];
  const css = mine.map((i) => `[data-plan-chip="${i.code}"]::after{content:${JSON.stringify(i.status === "passed" ? s.passedChip : s.inPlan)};font-family:var(--font-mono),monospace;font-size:.75rem;text-transform:uppercase;letter-spacing:.06em;white-space:nowrap}`).join("");
  const target = store.plans.find((p) => p.id === planId);
  const already = target ? current(target).items.find((i) => i.code === code) : undefined;

  function add() {
    if (!store) return;
    if (newer) return setFailed(true);
    const res = addCourse(store, planId, code, choice, `+ ${code} · ${termName(choice, locale)}`, { id: crypto.randomUUID(), title: s.untitled, label: s.create }, Date.now());
    if (!res) return;
    if (!saveStore(localStorage, res.store)) return setFailed(true); // nothing was added: say so, keep the picker open
    setFailed(false);
    setStore(res.store);
    setPlanId(res.planId);
    setOpen(false);
    setDone({ title: current(res.store.plans.find((p) => p.id === res.planId)!).title || s.untitled, created: res.created });
    confirmAdded();
    toggle.current?.focus(); // the picker (and its Add button) is gone: keep keyboard focus on the toggle
  }

  return (
    <>
      {css && <style>{css}</style>}
      <div className="handoff flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            ref={toggle}
            type="button"
            className={`${buttonVariants({ size: "lg" })} confirm-host`}
            data-done={added ? "" : undefined}
            aria-expanded={open}
            aria-controls={id}
            onClick={(e) => {
              setPop(e.detail > 0); // detail 0: Enter/Space (keyboard-opened UI doesn't animate)
              setOpen(!open);
            }}
          >
            <IconSwap from={<PlusIcon />} to={<ConfirmCheck />} on={added} />
            {/* Both labels in one cell so the pill keeps its width; the hidden one is out of the accessible name. */}
            <span className="inline-grid">
              <span className={`[grid-area:1/1] ${added ? "invisible" : ""}`}>{s.addToPlan}</span>
              <span className={`[grid-area:1/1] ${added ? "" : "invisible"}`}>{s.added}</span>
            </span>
          </button>
          <span aria-live="polite" className="text-caption font-normal empty:hidden">
            {done && (
              <>
                {fill(s.addedTo, { plan: done.title })}{" "}
                <a href={`${prefix}/plan`} className="text-link underline">
                  {s.openPlan}
                </a>
              </>
            )}
          </span>
        </div>
        {done?.created && <p className="text-caption font-normal text-muted-foreground">{s.saved}</p>}
        {open && (
          // T17: grows out of the button above it (origin top left), 150 ms; closes instantly. T23: 20 px = the selects' 8 px + 12 px padding.
          <div id={id} className={`flex flex-wrap items-end gap-3 rounded-[20px] border bg-glass p-3 ${pop ? "origin-top-left animate-in fade-in-0 zoom-in-95 duration-150" : ""}`}>
            <label className="flex min-w-0 flex-col gap-1">
              <span className="label-mono text-muted-foreground">{s.choosePlan}</span>
              <select className={`${SELECT} h-11 max-w-60`} value={planId} onChange={(e) => setPlanId(e.target.value)}>
                {store.plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {current(p).title || s.untitled}
                  </option>
                ))}
                {store.plans.length < MAX_PLANS && <option value="new">{s.newPlanOption}</option>}
              </select>
            </label>
            <label className="flex min-w-0 flex-col gap-1">
              <span className="label-mono text-muted-foreground">{s.chooseTerm}</span>
              <select className={`${SELECT} h-11`} value={choice} onChange={(e) => setTerm(e.target.value)}>
                {all.map((t) => (
                  <option key={t} value={t}>
                    {termName(t, locale)}
                    {periods.length && !periods.includes(period(t)) ? ` (${s.notOffered})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className={buttonVariants({ variant: "secondary", size: "lg" })} onClick={add}>
              {s.add}
            </button>
            {failed && (
              <p role="alert" className="basis-full text-caption font-medium">
                {newer ? s.newerStore : s.saveError}
              </p>
            )}
            {already && <p className="basis-full text-caption font-normal">{fill(s.alreadyIn, { plan: current(target!).title || s.untitled, term: termName(already.start_term, locale) })}</p>}
          </div>
        )}
      </div>
    </>
  );
}
