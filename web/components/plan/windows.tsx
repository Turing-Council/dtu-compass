"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "@/components/toast";
import { current, isMain, type Plan, restore } from "@/lib/plan";
import { addCoursesChange, startStatus, thesisChange } from "@/lib/plan-add";
import { accountVersions, localVersions, type VersionRow } from "@/lib/plan-history";
import { fill, termIn } from "@/lib/plan-text";
import { listText, localSumText } from "@/lib/plan-words";
import { type CategoryKind, itemCategories } from "@/lib/programme";
import { AddCourses } from "./add-courses";
import { call, isFailed } from "./api";
import { CalendarPanel } from "./calendar-panel";
import { DeletePlan } from "./delete-plan";
import { FIRST_TITLE } from "./first-visit";
import { FullList } from "./full-list";
import type { WindowProps } from "./panel-window";
import { PlanForm } from "./plan-form";
import { usePlannerState } from "./planner-context";
import { SharePanel } from "./share-panel";
import { useAnswer } from "./use-answer";
import { useConnected } from "./use-connected";
import { usePlanActions } from "./use-plan-actions";
import { VersionHistory } from "./version-history";

/** The tabs of "Add courses". */
export type AddTab = "search" | "saved" | "suggested" | "thesis";

/** The one window the planner can have open (use-planner.ts `openWindow`). `only`: one part of the degree. */
export type PlanWindow =
  | { kind: "create" }
  | { kind: "edit" }
  | { kind: "add"; term: string; tab?: AddTab; only?: CategoryKind }
  | { kind: "share" }
  | { kind: "calendar"; term?: string }
  | { kind: "history" }
  | { kind: "delete" }
  | { kind: "full"; then: "create" | "import" | "copy" }; // five plans already

/**
 * Draws the open window: it reads `usePlannerState().window` and wires the window's part, which itself knows nothing of
 * the planner. planner.tsx puts it beside the page, inside the provider. A window that closes stays drawn until it is out
 * of sight, with the plan it was opened for.
 */
export function PlanWindows() {
  const { window, closeWindow, windowFocus, plan } = usePlannerState();
  const [shown, setShown] = useState<{ window: PlanWindow; n: number; plan: Plan | null } | null>(null);
  if (window && window !== shown?.window) setShown({ window, n: (shown?.n ?? 0) + 1, plan });
  if (!shown) return null;
  const props: WindowProps = { open: !!window, onOpenChange: (open) => !open && closeWindow(), finalFocus: windowFocus };
  const what = shown.window;
  const now = window ? plan : shown.plan;
  const key = shown.n;
  if (what.kind === "create") return <Create key={key} {...props} />;
  if (what.kind === "full") return <Full key={key} {...props} then={what.then} plan={shown.plan} />;
  if (!now) return null;
  if (what.kind === "edit") return <Edit key={key} {...props} plan={now} />;
  if (what.kind === "add") return <Add key={key} {...props} plan={now} what={what} />;
  if (what.kind === "share") return <ShareThis key={key} {...props} plan={now} />;
  if (what.kind === "calendar") return <Calendar key={key} {...props} plan={now} term={what.term} />;
  if (what.kind === "history") return <Versions key={key} {...props} plan={now} />;
  return <Delete key={key} {...props} plan={now} />;
}

type OfPlan = WindowProps & { plan: Plan };

function Create(props: WindowProps) {
  const { w, locale, programmes, addPlan, full } = usePlannerState();
  const [tooMany] = useState(full); // as it was when this opened: the new plan may be the fifth
  if (tooMany) return <Full {...props} then="create" plan={null} />;
  return <PlanForm {...props} s={w} locale={locale} programmes={programmes} onCreate={(plan, until) => addPlan(plan, w.didCreate, until)} />;
}

function Edit({ plan, ...props }: OfPlan) {
  const { w, locale, programmes, account, apply, undo } = usePlannerState();
  return (
    <PlanForm
      {...props}
      s={w}
      locale={locale}
      programmes={programmes}
      plan={plan}
      account={!!account?.open}
      onSave={(change) => {
        if (change) {
          apply(change);
          toast({ kind: "done", text: w.saved, action: { label: w.undo, onClick: undo } });
        }
        props.onOpenChange(false);
      }}
    />
  );
}

function Add({ plan, what, ...props }: OfPlan & { what: Extract<PlanWindow, { kind: "add" }> }) {
  const { w, locale, info, check, programmes, apply, undo } = usePlannerState();
  const online = useConnected();
  const parts = check.result?.requirements?.programme === plan.programme ? check.result?.requirements : null;
  const kinds = itemCategories(parts);
  const codes = parts?.categories.filter((c) => c.kind === what.only).flatMap((c) => c.groups.flatMap((g) => g.codes)) ?? [];
  const term = termIn(what.term, locale);
  const done = (text: string) => {
    toast({ kind: "done", text, action: { label: w.undo, onClick: undo } });
    props.onOpenChange(false);
  };
  return (
    <AddCourses
      {...props}
      s={w}
      locale={locale}
      plan={plan}
      info={info}
      term={what.term}
      tab={what.tab}
      part={what.only && { kind: what.only, codes: [...new Set(codes)] }}
      categories={Object.fromEntries(plan.items.flatMap((i) => (kinds[i.item_id] ? [[i.code, kinds[i.item_id]]] : [])))}
      msc={programmes.some((p) => p.code === plan.programme)}
      online={online}
      onAdd={(courses) => {
        const added = courses.map((c) => c.code);
        apply(addCoursesChange(added, what.term, startStatus(what.term, new Date()), locale));
        done(fill(w.added, { codes: listText(added, locale), term }));
      }}
      onAddThesis={(thesis) => {
        apply(thesisChange(w, thesis));
        done(fill(w.thesisAdded, { term }));
      }}
    />
  );
}

/** The button that opened the window, for the ones that hang on it. */
function useAnchor() {
  const { windowFocus } = usePlannerState();
  return () => {
    const to = windowFocus();
    return typeof to === "boolean" ? null : to;
  };
}

function ShareThis(props: OfPlan) {
  const { w, prefix } = usePlannerState();
  return <SharePanel {...props} s={w} prefix={prefix} anchor={useAnchor()} />;
}

function Calendar(props: OfPlan & { term?: string }) {
  const { w, locale, info } = usePlannerState();
  const term = props.term && isMain(props.term) ? props.term : undefined;
  return <CalendarPanel {...props} term={term} s={w} locale={locale} info={info} anchor={useAnchor()} />;
}

function Versions({ plan, ...props }: OfPlan) {
  const { w, locale, active, account, setActive, undo } = usePlannerState();
  const open = account?.open;
  // An account plan's versions are the account's: also those of another day, and an assistant's.
  const { last, again } = useAnswer<VersionRow[]>(open ? `${open.a.id} ${open.a.version}` : null, async () => {
    const r = await call("/api/v1/get_plan", { plan_id: open!.a.id, history: true });
    return r.status === 200 ? accountVersions(w, r.body?.history, open!.a.version, locale) : { error: "unavailable" };
  });
  const versions = open ? (isFailed(last) ? "failed" : last) : active ? localVersions(w, active, locale) : [];

  async function restoreInAccount(id: string, version: number, seen: number): Promise<number | null> {
    const r = await call("/api/v1/restore_plan_version", { plan_id: id, version, expect_version: seen });
    if (r.status !== 200 || !Number.isInteger(r.body?.version)) {
      toast({ kind: "problem", text: w.restoreFailed });
      return null;
    }
    await account?.load(id, undefined, true); // as a reload: this window stays
    return r.body!.version as number;
  }
  async function goBack(row: VersionRow, when: string) {
    const text = when ? fill(w.wentBack, { when: when.charAt(0).toLowerCase() + when.slice(1) }) : fill(w.didBack, { what: row.text });
    if (!open) {
      setActive((p) => restore(p, Number(row.id), fill(w.didBack, { what: row.text }), Date.now()));
      return toast({ kind: "done", text, action: { label: w.undo, onClick: undo } });
    }
    const { id, version } = open.a;
    const made = await restoreInAccount(id, Number(row.id), version);
    if (made !== null) toast({ kind: "done", text, action: { label: w.undo, onClick: () => void restoreInAccount(id, version, made) } });
  }
  return <VersionHistory {...props} s={w} locale={locale} name={plan.title} versions={versions} onRetry={again} onGoBack={(row, when) => void goBack(row, when)} />;
}

function Delete({ plan, ...props }: OfPlan) {
  const { w, account, deletePlan, windowFocus } = usePlannerState();
  // The last plan is gone: its name is no longer there, the first visit's title is.
  const focus = () => {
    const to = windowFocus();
    return to === true ? (document.getElementById(FIRST_TITLE) ?? true) : to;
  };
  const [name] = useState(plan.title); // the next plan is open while this one goes away
  const [where] = useState<"account" | "browser">(account?.open ? "account" : "browser");
  return (
    <DeletePlan
      {...props}
      finalFocus={focus}
      s={w}
      name={name}
      where={where}
      onDelete={async () => {
        const gone = await deletePlan();
        toast(gone ? { kind: "done", text: fill(w.deleted, { name }) } : { kind: "problem", text: w.deleteFailed });
      }}
    />
  );
}

/** "You already have 5 plans": `onRoom` goes on with what was started, once there is room for one more. */
export function FullWindow({ onRoom, ...props }: WindowProps & { onRoom: () => void }) {
  const { w, locale, store, info, programmes, account, active, max, full, choices } = usePlannerState();
  const { deleteOne } = usePlanActions();
  const [gone, setGone] = useState(false);
  const goOn = useEffectEvent(onRoom);
  useEffect(() => {
    if (gone && !full) goOn(); // the list is one shorter from the next render on
  }, [gone, full]);
  const openKey = account?.open ? `acct:${account.open.a.id}` : active?.id;
  const [plans] = useState(() =>
    choices
      .filter((c) => c.account === !!account)
      .map((c) => {
        const local = store.plans.find((p) => p.id === c.key);
        return { key: c.key, name: local ? current(local).title : c.title, detail: local ? localSumText(w, local, info, programmes, locale) : null, open: c.key === openKey };
      }),
  );
  return (
    <FullList
      {...props}
      s={w}
      plans={plans}
      max={max}
      where={account ? "account" : "browser"}
      onDelete={async (key) => {
        if (await deleteOne(key)) setGone(true);
        else toast({ kind: "problem", text: w.deleteFailed });
      }}
    />
  );
}

/** `plan`: the one to copy, as it was: it may be the one that is deleted. */
function Full({ then, plan, ...props }: WindowProps & { then: "create" | "import" | "copy"; plan: Plan | null }) {
  const { openWindow, closeWindow } = usePlannerState();
  const { copyNow, toImport } = usePlanActions();
  function goOn() {
    if (then === "create") return openWindow({ kind: "create" });
    closeWindow();
    if (then === "import") toImport();
    else if (plan) void copyNow(plan);
  }
  return <FullWindow {...props} onRoom={goOn} />;
}
