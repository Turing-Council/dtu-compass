"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { type Failed, parsePaste } from "@/app/(site)/plan/actions";
import { PAGE_BODY } from "@/components/page-body";
import { Skeleton } from "@/components/skeleton";
import { toast } from "@/components/toast";
import { useLater } from "@/components/use-later";
import { latest } from "@/lib/latest";
import { defaultStart, type Plan, readImport } from "@/lib/plan";
import { freeTerm, hasResults, linkPart, noTermRow, takeOver } from "@/lib/plan-import";
import { pastedPlan } from "@/lib/plan-new";
import { planRows } from "@/lib/plan-rows";
import { fill, plural } from "@/lib/plan-text";
import { degreeTotal, planTerms } from "@/lib/plan-view";
import { isFailed } from "./api";
import { ImportForm, type ImportProblem } from "./import-form";
import { ImportPreview, type PreviewRow } from "./import-preview";
import { usePlannerState } from "./planner-context";
import { SharedPlan } from "./shared-plan";
import { useCourseInfo } from "./use-course-info";
import { usePlanCheck } from "./use-plan-check";
import { useSignedOut } from "./use-signed-out";

/** What was read. `link`: somebody's plan to look at; else the student's own, to add. `noTerm`: the codes that came without a semester. */
type Incoming = { plan: Plan; link: boolean; noTerm: string[]; term: string };
const MOST_ROWS = 5;
const loadFull = () => import("./full-window");

/**
 * /plan/import (ACC-01, SHR-01, SHR-03). With a plan link in the address it shows that plan, view only; else a paste or a
 * file is read and shown before it is added. Nothing is saved before the button that says so. The address is read in the
 * browser only: what is behind # never reaches a server.
 */
export function ImportPlan() {
  const { w: s, prefix } = usePlannerState();
  const [read, setRead] = useState<Incoming | null>(null);
  const [opening, setOpening] = useState(true);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<ImportProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask] = useState(latest);
  const field = useRef<HTMLTextAreaElement>(null);
  const back = `${prefix}/plan`;

  // The plan in the address, also when a link is pasted into the form or the browser goes back.
  useEffect(() => {
    async function follow() {
      const isLast = ask();
      const hash = location.hash.slice(1);
      const plan = hash.length > 3 ? await readImport(hash).catch(() => null) : null;
      if (!isLast()) return;
      setRead(plan && { plan: { ...plan, title: plan.title || s.nameOther }, link: true, noTerm: [], term: "" });
      setProblem(hash.length > 3 && !plan ? "importNoPlan" : null);
      setBusy(false);
      setOpening(false);
    }
    void follow();
    addEventListener("hashchange", follow);
    return () => removeEventListener("hashchange", follow);
  }, [ask, s.nameOther]);

  function fail(why: ImportProblem) {
    setProblem(why);
    setBusy(false);
    field.current?.focus();
  }
  async function show(input: string, file = false) {
    if (!input.trim()) return fail(file ? "importNotFile" : "importEmpty");
    const link = file ? null : linkPart(input);
    if (link) {
      if (location.hash.slice(1) === link) return fail("importNoPlan"); // tried already
      location.hash = link; // `follow` goes on
      return;
    }
    const isLast = ask();
    setBusy(true);
    setProblem(null);
    const own = await readImport(input).catch(() => null);
    if (!isLast()) return;
    if (own) {
      setBusy(false);
      return setRead({ plan: { ...own, title: own.title || s.nameOther }, link: false, noTerm: [], term: "" });
    }
    if (file) return fail("importNotFile");
    const res = await parsePaste(input).catch((): Failed => ({ error: "unavailable" }));
    if (!isLast()) return;
    if (isFailed(res)) return fail("importLater");
    const term = freeTerm(res.items, defaultStart(new Date()));
    const pasted = res.items.length ? pastedPlan(res.items, s.nameOther, term) : null;
    if (!pasted) return fail("importUnreadable");
    setBusy(false);
    setRead({ plan: pasted.plan, link: false, noTerm: res.items.filter((i) => !i.term).map((i) => i.code), term });
  }

  if (opening)
    return (
      <div className={PAGE_BODY}>
        <h1 className="font-heading text-title">{s.importPlan}</h1>
        <p role="status" className="sr-only">
          {s.opening}
        </p>
      </div>
    );
  if (read)
    return (
      <Read
        {...read}
        onCancel={() => {
          setRead(null);
          requestAnimationFrame(() => field.current?.focus());
        }}
      />
    );
  return (
    <ImportForm
      s={s}
      back={back}
      text={text}
      onText={(t) => {
        setText(t);
        setProblem(null);
      }}
      problem={problem}
      busy={busy}
      onShow={() => void show(text)}
      onFile={async (f) => void show(f.size < 200_000 ? await f.text() : "", true)}
      field={field}
    />
  );
}

/** A plan that was read, with its courses' facts and its check, and the way into the student's plans. */
function Read({ plan, link, noTerm, term, onCancel }: Incoming & { onCancel: () => void }) {
  const { s: parts, w: s, locale, prefix, programmes, online, full, addPlan } = usePlannerState();
  const { info } = useCourseInfo(plan, online, locale);
  const { check, sharedKey } = usePlanCheck(plan, online);
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState<ReactNode>(null);
  const signedOut = useSignedOut();
  const list = useLater(loadFull); // "You already have 5 plans"
  const [waiting, setWaiting] = useState({ own: false, n: 0 }); // what goes on after it; `n`: a new list each time
  const checked = check.key === sharedKey ? check.result : null;
  const stuck = !checked && check.state !== "busy" && check.state !== "idle";

  async function add(own: boolean) {
    if (full) {
      setWaiting({ own, n: waiting.n + 1 });
      return list.setOpen(true);
    }
    list.setOpen(false);
    setAdding(true);
    setFailed(null);
    const kept = await addPlan(takeOver(plan, own), own && !link ? s.didImport : s.didCopy);
    if (kept !== true) {
      const why = kept === "signedOut" ? signedOut() : s.notAdded;
      setAdding(false);
      setFailed(why);
      if (link) toast({ kind: "problem", text: why });
      return;
    }
    const graded = plan.items.some((i) => i.grade != null);
    toast({ kind: "done", text: !link ? fill(s.importDone, { name: plan.title }) : !own ? s.copiedToMine : graded ? s.ownAdded : s.ownAddedStatus });
    router.push(`${prefix}/plan`);
  }

  const rows = useMemo(() => {
    const terms = planTerms(plan, info, { total: degreeTotal(plan, checked?.requirements) });
    const found = planRows(checked?.issues ?? [], new Set(), { s: parts, locale, plan, info, terms, now: new Date() }).filter((r) => r.kind !== "tip");
    const extra = noTermRow(s, noTerm, term, locale);
    const all: PreviewRow[] = found.map((r, n) => ({ kind: r.kind, title: r.title, text: n === 0 ? `${r.text} ${s.fixLater}`.trim() : r.text }));
    return [...all.slice(0, MOST_ROWS), ...(all.length > MOST_ROWS ? [{ kind: "tip" as const, title: plural(s, "previewMore", all.length - MOST_ROWS) }] : []), ...(extra ? [{ kind: "warning" as const, ...extra }] : [])];
  }, [checked, noTerm, term, s, parts, locale, plan, info]);

  const known = plan.items.every((i) => info[i.code]) || !!checked || stuck;
  if (link && !known)
    return (
      <div className={`${PAGE_BODY} flex flex-col gap-6`}>
        <h1 className="text-title [overflow-wrap:anywhere]">{plan.title}</h1>
        <p role="status" className="sr-only">
          {s.opening}
        </p>
        <div className="grid gap-4 lg:grid-cols-4">
          <Skeleton of="semester" />
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} of="semester" className="max-lg:hidden" />
          ))}
        </div>
      </div>
    );
  return (
    <>
      {link ? (
        <SharedPlan s={s} parts={parts} locale={locale} plan={plan} info={info} checked={checked} programmes={programmes} busy={adding} onCopy={() => void add(false)} onOwn={() => void add(hasResults(plan))} />
      ) : (
        <ImportPreview
          s={s}
          locale={locale}
          back={`${prefix}/plan`}
          plan={plan}
          info={info}
          rows={rows}
          note={checked ? null : stuck ? s.previewUnchecked : s.previewChecking}
          adding={adding}
          failed={failed}
          onAdd={() => void add(true)}
          onCancel={onCancel}
        />
      )}
      {list.Part && <list.Part key={waiting.n} open={list.open} onOpenChange={list.setOpen} onRoom={() => void add(waiting.own)} />}
      {list.problem}
    </>
  );
}
