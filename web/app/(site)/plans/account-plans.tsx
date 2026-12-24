"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AssistantIsland } from "@/components/assistant-island";
import { EmptyState } from "@/components/empty-state";
import { PageHead } from "@/components/page-head";
import { call } from "@/components/plan/api";
import { useLocalPlans } from "@/components/plan/use-local-plans";
import { downloadPlan } from "@/components/plan/use-share";
import { SignedOut } from "@/components/signed-out";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { useLater } from "@/components/use-later";
import { onAnswered } from "@/lib/approval";
import { callTool } from "@/lib/call-tool";
import { fill } from "@/lib/format";
import { afterRow, type Facts, factsOf, onTop, openHash, type PlanRow, rowsOf } from "@/lib/my-plans";
import { current, importToAccount, type LocalPlan, newLocal, type Plan, saveToAccount } from "@/lib/plan";
import type { Change } from "@/lib/plan-changes";
import { BrowserPlans } from "./browser-plans";
import { Frame, type PlansProps } from "./my-plans";
import { type Deed, PlanCard } from "./plan-row";

const loadForm = () => import("@/components/plan/plan-form").then((m) => ({ default: m.PlanForm }));
const loadShare = () => import("@/components/plan/share-panel").then((m) => ({ default: m.SharePanel }));
const loadDelete = () => import("@/components/plan/delete-plan").then((m) => ({ default: m.DeletePlan }));

const card = (id: string) => document.getElementById(`plan-${id}`);
const dots = (id: string) => card(id)?.querySelector<HTMLElement>("[data-dots]") ?? null;
const newPlan = () => document.getElementById("new-plan");

/**
 * The plans in the account (PLAN-01), the last changed one first, and what can be done with each. The list is there at once;
 * each plan's programme and sums follow (`get_plan`). Every change is one of the student's own tool calls, and the row changes only
 * after the account has said yes. Coming back to the tab, or an answer of the assistant that changed a plan, asks again.
 */
export function AccountPlans({ first, max, title, lead, s, w, when, assistant, locale, programmes, children }: PlansProps & { first: Parameters<typeof rowsOf>[0]; max: number }) {
  const router = useRouter();
  const local = useLocalPlans();
  const prefix = locale === "da" ? "/da" : "";
  const [now] = useState(() => new Date());
  const [rows, setRows] = useState(() => rowsOf(first));
  const [facts, setFacts] = useState<Record<string, Facts | null>>({}); // null: could not load
  const [busy, setBusy] = useState<string | null>(null); // the plan something is done with, one at a time
  const [failed, setFailed] = useState<{ id: string; signedOut: boolean } | null>(null); // a plan of this browser that could not be saved
  const [goTo, setGoTo] = useState<{ id: string | null } | null>(null); // gets the focus once it is there; null: the button "New plan"
  const [on, setOn] = useState<{ id: string; facts: Facts } | null>(null); // the plan a window is about; null: a new one
  const [leaving, setLeaving] = useState<PlanRow | null>(null); // the plan "Delete …?" asks about
  const form = useLater(loadForm);
  const share = useLater(loadShare);
  const ask = useLater(loadDelete);
  const seen = useRef(new Map<string, string>());
  const full = rows.length >= max ? fill(s.full, { n: max }) : null;

  const look = useCallback(async (id: string) => {
    const r = await callTool("/api/v1/get_plan", { plan_id: id });
    if (r.status === 401) {
      setFacts((all) => ({ ...all, [id]: all[id] ?? null }));
      return "signedOut";
    }
    const f = r.body && factsOf(r.body, new Date());
    setFacts((all) => ({ ...all, [id]: f ?? all[id] ?? null }));
    return f;
  }, []);
  useEffect(() => {
    for (const r of rows) {
      if (seen.current.get(r.id) === r.changed) continue;
      seen.current.set(r.id, r.changed);
      void look(r.id);
    }
  }, [rows, look]);

  const again = useCallback(async () => {
    const me = await callTool("/api/v1/get_me");
    if (me.body?.plans) setRows(rowsOf(me.body.plans)); // else what is on the page stays
    else if (me.status === 401) toast({ kind: "problem", text: <SignedOut s={s} /> });
  }, [s]);
  useEffect(() => {
    const back = () => document.visibilityState === "visible" && void again();
    document.addEventListener("visibilitychange", back);
    const answered = onAnswered((e) => e.outcome === "deleted" && void again());
    return () => {
      document.removeEventListener("visibilitychange", back);
      answered();
    };
  }, [again]);
  useEffect(() => {
    if (goTo) (goTo.id ? card(goTo.id)?.querySelector("a") : newPlan())?.focus();
  }, [goTo]);

  const problem = (text: string, signedOut?: boolean) => toast({ kind: "problem", text: signedOut ? <SignedOut s={s} /> : text });
  function added(id: string, name: string, text: string) {
    setRows((all) => onTop(all, { id, name, changed: "now" }));
    setGoTo({ id });
    toast({ kind: "done", text });
  }

  /** "New plan": the account has it before it opens. */
  async function create(plan: Plan) {
    const { accountId, done } = await importToAccount(newLocal(plan, "new", "", 0), plan.title, call);
    if (!accountId) return done;
    form.setOpen(false);
    router.push(`${prefix}/plan${openHash(`acct:${accountId}`)}`);
    return true;
  }

  async function edit(id: string, { account }: Facts, change: Change | null) {
    form.setOpen(false);
    if (!change || busy) return;
    setBusy(id);
    const next = change.edit(account.plan);
    const saved = await saveToAccount(account, next, change.label, call);
    // Somebody else changed it meanwhile: the row shows that, and the student decides again.
    if (typeof saved === "string" || "version" in saved) await look(id);
    setBusy(null);
    if (typeof saved !== "string" && "version" in saved) {
      seen.current.set(id, "now");
      setRows((all) => onTop(all, { id, name: next.title, changed: "now" }));
      return setGoTo({ id });
    }
    problem(fill(saved === "conflict" ? s.editConflict : s.editFailed, { name: account.plan.title || s.untitled }), saved === "signedOut");
  }

  /** Private, with the grades, first in the list. */
  async function copy(id: string, { account: { plan } }: Facts) {
    const name = fill(w.copyOf, { name: plan.title || s.untitled }).slice(0, 120);
    const mine = newLocal({ ...plan, title: name }, "copy", "", 0);
    setBusy(id);
    let made = await importToAccount(mine, name, call);
    if (made.accountId && made.done !== true) made = await importToAccount({ ...mine, account_id: made.accountId }, name, call); // only the grades again
    setBusy(null);
    if (!made.accountId) return problem(fill(s.copyFailed, { name: plan.title || s.untitled }), made.done === "signedOut");
    added(made.accountId, name, fill(s.inAccount, { name }));
    if (made.done !== true) problem(fill(s.copyNoGrades, { name }));
  }

  async function remove({ id, ...row }: PlanRow) {
    if (busy) return;
    const name = row.name || s.untitled;
    setBusy(id);
    const r = await callTool("/api/v1/delete_plan", { plan_id: id });
    setBusy(null);
    if (!r.body && r.status !== 404) return problem(fill(s.deleteFailed, { name }), r.status === 401); // 404: it was gone already
    setGoTo({ id: afterRow(rows, id) });
    setRows((all) => all.filter((p) => p.id !== id));
    toast({ kind: "done", text: fill(w.deleted, { name }) });
  }

  async function keep(p: LocalPlan) {
    if (busy) return;
    const name = current(p).title || s.untitled;
    setBusy(p.id);
    setFailed(null);
    const { accountId, done } = await importToAccount(p, name, call);
    setBusy(null);
    if (accountId && done !== true) local.link(p.id, accountId); // the next press sends only the grades, and never makes a second plan
    if (!accountId || done !== true) return setFailed({ id: p.id, signedOut: done === "signedOut" });
    local.drop(p.id); // only now: the account has all of it
    added(accountId, name, fill(s.inAccount, { name }));
  }

  async function deed(row: PlanRow, what: Deed) {
    if (busy) return;
    if (what === "delete") {
      setLeaving(row);
      return ask.setOpen(true);
    }
    const f = facts[row.id] ?? (await look(row.id));
    if (!f || f === "signedOut") return problem(fill(s.openFailed, { name: row.name || s.untitled }), f === "signedOut");
    if (what === "copy") return void copy(row.id, f);
    if (what === "download") return downloadPlan(f.account.plan);
    setOn({ id: row.id, facts: f });
    (what === "edit" ? form : share).setOpen(true);
  }

  const none = rows.length === 0;
  const buttons = [
    full ? (
      <Button key="import" variant="secondary" disabled focusableWhenDisabled aria-describedby="plans-full" className={OFF}>
        {w.importPlan}
      </Button>
    ) : (
      <Link key="import" href={`${prefix}/plan/import`} className={buttonVariants({ variant: "secondary" })}>
        {w.importPlan}
      </Link>
    ),
    <Button
      key="new"
      id="new-plan"
      disabled={!!full}
      focusableWhenDisabled
      aria-describedby={full ? "plans-full" : undefined}
      {...form.soon}
      onClick={() => {
        setOn(null);
        form.setOpen(true);
      }}
      className={OFF}
    >
      {w.newTitle}
    </Button>,
  ];
  const back = (id: string | undefined) => () => (id ? dots(id) : newPlan()) ?? true;
  return (
    <Frame
      card={children}
      head={
        <PageHead title={title} text={lead}>
          {!none && (
            <div className="flex flex-col gap-2 lg:items-end">
              <div className="flex gap-2.5 max-lg:*:flex-1">{buttons}</div>
              {full && (
                <p id="plans-full" className="text-detail text-muted-foreground">
                  {full}
                </p>
              )}
            </div>
          )}
        </PageHead>
      }
    >
      {none ? (
        <EmptyState title={s.none} actions={[...buttons].reverse()}>
          {s.noneText}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-3 lg:gap-4">
          {rows.map((r) => (
            <PlanCard key={r.id} row={r} facts={facts[r.id]} busy={busy === r.id} full={full} onDeed={(what) => void deed(r, what)} s={s} w={w} when={when} now={now} locale={locale} programmes={programmes} closeLabel={w.close} />
          ))}
        </ul>
      )}
      <BrowserPlans plans={local.store?.plans ?? []} save={local.flags.frozen ? undefined : { onSave: (p) => void keep(p), busy, failed, full }} s={s} w={w} locale={locale} programmes={programmes} />
      {form.Part &&
        (on ? (
          <form.Part key={on.id} open={form.open} onOpenChange={form.setOpen} finalFocus={back(on.id)} s={w} locale={locale} programmes={programmes} plan={on.facts.account.plan} account onSave={(change) => void edit(on.id, on.facts, change)} />
        ) : (
          <form.Part key="new" open={form.open} onOpenChange={form.setOpen} finalFocus={back(undefined)} s={w} locale={locale} programmes={programmes} onCreate={create} />
        ))}
      {on && share.Part && <share.Part key={`share-${on.id}`} open={share.open} onOpenChange={share.setOpen} finalFocus={back(on.id)} s={w} plan={on.facts.account.plan} prefix={prefix} anchor={() => dots(on.id)} />}
      {leaving && ask.Part && <ask.Part open={ask.open} onOpenChange={ask.setOpen} finalFocus={back(leaving.id)} s={w} name={leaving.name || s.untitled} where="account" onDelete={() => void remove(leaving)} />}
      {form.problem || share.problem || ask.problem}
      <AssistantIsland s={assistant} locale={locale} onEvent={(e) => e.type === "write" && void again()} />
    </Frame>
  );
}

const OFF = "data-disabled:cursor-not-allowed data-disabled:opacity-45";
