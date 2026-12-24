"use client";

import { useRef, useState } from "react";
import { toast } from "@/components/toast";
import { isMain, type Plan } from "@/lib/plan";
import { addCoursesChange, startStatus, thesisChange } from "@/lib/plan-add";
import type { Change } from "@/lib/plan-changes";
import { rulesOf } from "@/lib/plan-checks";
import { accountVersions, localVersions, type VersionRow } from "@/lib/plan-history";
import { fill, termIn } from "@/lib/plan-text";
import { listText } from "@/lib/plan-words";
import { itemCategories } from "@/lib/programme";
import { AddCourses } from "./add-courses";
import { call, isFailed } from "./api";
import { CalendarPanel } from "./calendar-panel";
import { DeletePlan } from "./delete-plan";
import { FIRST_TITLE } from "./first-visit";
import FullWindow from "./full-window";
import type { WindowProps } from "./panel-window";
import { PlanForm } from "./plan-form";
import { usePlannerState } from "./planner-context";
import { SharePanel } from "./share-panel";
import { useAnswer } from "./use-answer";
import { useConnected } from "./use-connected";
import { usePlanActions } from "./use-plan-actions";
import { useSignedOut } from "./use-signed-out";
import { VersionHistory } from "./version-history";
import type { PlanWindow } from "./windows";

/**
 * Draws the open window: it reads `usePlannerState().window` and wires the window's part, which itself knows nothing of
 * the planner. In a file of its own (windows.tsx loads it). A window that closes stays drawn until it is out
 * of sight, with the plan it was opened for; a press on it then does nothing (`open` is false), so nothing is kept twice.
 */
export default function PlanWindowsBody() {
  const { window, closeWindow, windowFocus, plan, active } = usePlannerState();
  const [shown, setShown] = useState<{ window: PlanWindow; n: number; plan: Plan | null; until?: string } | null>(null);
  if (window && window !== shown?.window) setShown({ window, n: (shown?.n ?? 0) + 1, plan, until: active?.until ?? undefined });
  if (!shown) return null;
  const props: WindowProps = { open: !!window, onOpenChange: (open) => !open && closeWindow(), finalFocus: windowFocus };
  const what = shown.window;
  const now = window ? plan : shown.plan;
  const key = shown.n;
  if (what.kind === "create") return <Create key={key} {...props} />;
  if (what.kind === "full") return <Full key={key} {...props} then={what.then} plan={shown.plan} until={shown.until} />;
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
  return <PlanForm {...props} s={w} locale={locale} programmes={programmes} onCreate={(plan, until) => !props.open || addPlan(plan, w.didCreate, until)} />;
}

function Edit({ plan, ...props }: OfPlan) {
  const { w, locale, programmes, account, apply } = usePlannerState();
  return (
    <PlanForm
      {...props}
      s={w}
      locale={locale}
      programmes={programmes}
      plan={plan}
      account={!!account?.open}
      onSave={(change) => {
        if (change && props.open) apply({ ...change, said: w.saved });
        props.onOpenChange(false);
      }}
    />
  );
}

function Add({ plan, what, ...props }: OfPlan & { what: Extract<PlanWindow, { kind: "add" }> }) {
  const { w, locale, info, check, programmes, apply } = usePlannerState();
  const online = useConnected();
  const parts = rulesOf(check.result, plan);
  const kinds = itemCategories(parts);
  const groups = parts?.categories.find((c) => c.kind === what.only)?.groups ?? [];
  const rule = groups.find((g) => g.id === what.rule);
  const term = termIn(what.term, locale);
  const add = (change: Change, said: string) => {
    if (!props.open) return;
    apply({ ...change, said });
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
      part={what.only && { name: rule?.label ?? w[`part_${what.only}`], codes: [...new Set((rule ? [rule] : groups).flatMap((g) => g.codes))] }}
      categories={Object.fromEntries(plan.items.flatMap((i) => (kinds[i.item_id] ? [[i.code, kinds[i.item_id]]] : [])))}
      msc={programmes.some((p) => p.code === plan.programme)}
      online={online}
      onAdd={(courses) => {
        const added = courses.map((c) => c.code);
        add(addCoursesChange(added, what.term, startStatus(what.term, new Date()), locale), fill(w.added, { codes: listText(added, locale), term }));
      }}
      onAddThesis={(thesis) => add(thesisChange(w, thesis), fill(w.thesisAdded, { term }))}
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
  const { w, locale, active, account, goBack } = usePlannerState();
  const signedOut = useSignedOut();
  const busy = useRef(false); // an account answers later: one press until then
  const open = account?.open;
  // An account plan's versions are the account's: also those of another day, and an assistant's.
  const { last, again } = useAnswer<VersionRow[] | "signedOut">(open ? `${open.a.id} ${open.a.version}` : null, async () => {
    const r = await call("/api/v1/get_plan", { plan_id: open!.a.id, history: true });
    if (r.status === 401) return "signedOut";
    return r.status === 200 ? accountVersions(w, r.body?.history, open!.a.version, locale) : { error: "unavailable" };
  });
  const versions = open ? (isFailed(last) ? "failed" : last) : active ? localVersions(w, active, locale) : [];

  async function restoreInAccount(id: string, version: number, seen: number): Promise<number | null> {
    const r = await call("/api/v1/restore_plan_version", { plan_id: id, version, expect_version: seen });
    if (r.status !== 200 || !Number.isInteger(r.body?.version)) {
      toast({ kind: "problem", text: r.status === 401 ? signedOut() : w.restoreFailed });
      return null;
    }
    await account?.load(id, undefined, true);
    return r.body!.version as number;
  }
  /** Then the window goes: every row stands somewhere else now, and a second press would hit another one. */
  async function pressed(row: VersionRow, when: string) {
    if (!props.open || busy.current) return;
    const text = when ? fill(w.wentBack, { when: when.charAt(0).toLowerCase() + when.slice(1) }) : fill(w.didBack, { what: row.text });
    if (!open) {
      goBack(Number(row.id), fill(w.didBack, { what: row.text }), text);
      return props.onOpenChange(false);
    }
    const { id, version } = open.a;
    busy.current = true;
    const made = await restoreInAccount(id, Number(row.id), version);
    busy.current = false;
    if (made === null) return;
    props.onOpenChange(false);
    toast({ kind: "done", text, action: { label: w.undo, onClick: () => void restoreInAccount(id, version, made) } });
  }
  return <VersionHistory {...props} s={w} locale={locale} name={plan.title || w.untitled} versions={versions === "signedOut" ? "failed" : versions} failed={versions === "signedOut" ? signedOut() : undefined} onRetry={again} onGoBack={(row, when) => void pressed(row, when)} />;
}

function Delete({ plan, ...props }: OfPlan) {
  const { w, active, account, deletePlan, windowFocus } = usePlannerState();
  const signedOut = useSignedOut();
  // The last plan is gone: its name is no longer there, the first visit's title is.
  const focus = () => {
    const to = windowFocus();
    return to === true ? (document.getElementById(FIRST_TITLE) ?? true) : to;
  };
  const [name] = useState(plan.title || w.untitled); // the next plan is open while this one goes away
  const [where] = useState<"account" | "browser">(account?.open ? "account" : "browser");
  const [id] = useState(active?.id ?? "");
  return (
    <DeletePlan
      {...props}
      finalFocus={focus}
      s={w}
      name={name}
      where={where}
      onDelete={async () => {
        if (!props.open) return;
        const gone = await deletePlan(id);
        toast(gone === true ? { kind: "done", text: fill(w.deleted, { name }) } : { kind: "problem", text: gone === "signedOut" ? signedOut() : w.deleteFailed });
      }}
    />
  );
}

/** `plan` and `until`: the one to copy, as it was: it may be the one that is deleted. */
function Full({ then, plan, until, ...props }: WindowProps & { then: "create" | "import" | "copy"; plan: Plan | null; until?: string }) {
  const { openWindow, closeWindow } = usePlannerState();
  const { copyNow, toImport } = usePlanActions();
  function goOn() {
    if (then === "create") return openWindow({ kind: "create" });
    closeWindow();
    if (then === "import") toImport();
    else if (plan) void copyNow(plan, until);
  }
  return <FullWindow {...props} onRoom={goOn} />;
}
