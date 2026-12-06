"use client";

import { useEffect, useId, useState } from "react";
import { BTN, fill, SELECT, termName } from "@/app/(site)/plan/shared";
import { buttonVariants } from "@/components/ui/button";
import { addTerms, commit, current, defaultStart, KEY, loadStore, MAX_PLANS, newItemId, newLocal, parseStore, period, saveStore, type Store } from "@/lib/plan";

const CODE = /^[A-Z0-9]{1,10}$/;

/**
 * The course page's plan island: "Add to plan" (pick a plan and a term, default the next term the course is
 * offered in) and the ✓ marks on prerequisite and unlock chips, drawn with CSS on the chips' `data-plan-chip`
 * attribute so the server-rendered chips are never touched.
 */
export default function PlanIslandBody({ code, periods, s, locale }: { code: string; periods: string[]; s: Record<string, string>; locale: "en" | "da" }) {
  const [store, setStore] = useState<Store | null>(null);
  const [open, setOpen] = useState(false);
  const [planId, setPlanId] = useState("new");
  const [term, setTerm] = useState("");
  const [done, setDone] = useState<{ title: string; created: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [newer, setNewer] = useState(false); // plans saved by a newer planner: never written from here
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

  if (!store) return null;
  const active = store.plans.find((p) => p.id === store.active);
  const mine = active ? current(active).items.filter((i) => i.status !== "failed" && CODE.test(i.code)) : [];
  const css = mine.map((i) => `[data-plan-chip="${i.code}"]::after{content:${JSON.stringify(i.status === "passed" ? s.passedChip : s.inPlan)};font-family:var(--font-mono),monospace;font-size:.75rem;text-transform:uppercase;letter-spacing:.06em;white-space:nowrap}`).join("");
  const target = store.plans.find((p) => p.id === planId);
  const already = target ? current(target).items.find((i) => i.code === code) : undefined;

  function add() {
    if (!store) return;
    if (newer) return setFailed(true);
    let next = store;
    let created = false;
    let local = store.plans.find((p) => p.id === planId);
    if (!local) {
      if (store.plans.length >= MAX_PLANS) return;
      local = newLocal({ title: s.untitled, programme: null, start_term: choice, ects_target: 30, items: [] }, crypto.randomUUID(), s.create, Date.now());
      next = { ...store, plans: [...store.plans, local] };
      created = true;
    }
    const plan = current(local);
    const updated = commit(local, { ...plan, items: [...plan.items, { item_id: newItemId(plan), code, start_term: choice, status: "planned" }] }, `+ ${code} · ${termName(choice, locale)}`, Date.now());
    next = { ...next, active: updated.id, plans: next.plans.map((p) => (p.id === updated.id ? updated : p)) };
    if (!saveStore(localStorage, next)) return setFailed(true); // nothing was added: say so, keep the picker open
    setFailed(false);
    setStore(next);
    setPlanId(updated.id);
    setOpen(false);
    setDone({ title: plan.title || s.untitled, created });
  }

  return (
    <>
      {css && <style>{css}</style>}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={buttonVariants({ size: "lg" })} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            + {s.addToPlan}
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
          <div id={id} className="flex flex-wrap items-end gap-3 rounded-lg border bg-glass p-3">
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
            <button type="button" className={`${BTN} h-11`} onClick={add}>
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
