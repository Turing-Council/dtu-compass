"use client";

import { useEffect, useState } from "react";
import { type Checked, checkPlan, type Failed, parsePaste, type Template, templatePlan, templates } from "@/app/(site)/plan/actions";
import { asCopy, isPlanLink, type Plan, readImport, stripGrades } from "@/lib/plan";
import { previewFindings } from "@/lib/plan-checks";
import { pastedPlan } from "@/lib/plan-new";
import { fill, type S } from "@/lib/plan-text";
import { isFailed } from "./api";

// Where a whole new plan comes from, before it is added (ACC-01). Adding it is ./use-add-plan.ts.

/** A plan on its way in: `label` names its first history step, `fromLink` asks for the "from a link" warning. */
export type Incoming = { plan: Plan; warnings: string[]; fromLink: boolean; label: string };

/** The programme templates, asked for once: `list` is null while loading; `tpl` is the chosen id, the first at the start. */
export function useTemplates() {
  const [list, setList] = useState<Template[] | "failed" | null>(null);
  const [tpl, setTpl] = useState("");
  useEffect(() => {
    void templates().then(
      (res) => {
        setList(isFailed(res) ? "failed" : res);
        if (!isFailed(res) && res[0]) setTpl(res[0].id);
      },
      () => setList("failed"),
    );
  }, []);
  return { list, tpl, setTpl };
}

/**
 * Reading a plan from a template or from text (a plan link, a plan file's content or a pasted study plan). `preview` is
 * what was read, until `cancel`; `msg` says why nothing was; `busy` while reading. `fromImport`'s `start` is the term
 * for pasted courses that name none.
 */
export function usePlanSource(s: S, tn: (t: string) => string) {
  const [preview, setPreview] = useState<Incoming | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function fromTemplate(id: string, start: string) {
    setBusy(true);
    setMsg("");
    const res = await templatePlan(id, start).catch((): Failed => ({ error: "unavailable" }));
    setBusy(false);
    if (isFailed(res)) return setMsg(s.paused);
    setPreview({ plan: res.plan, warnings: [...res.warnings, ...res.itemWarnings], fromLink: false, label: res.title });
  }

  async function fromImport(text: string, start: string) {
    setBusy(true);
    setMsg("");
    try {
      const read = await readImport(text);
      const linked = read && isPlanLink(text) ? asCopy(read) : read; // SHR-03; a JSON file is the student's own
      if (linked) return setPreview({ plan: { ...linked, title: linked.title || s.untitled }, warnings: [], fromLink: true, label: s.importH });
      const res = await parsePaste(text).catch((): Failed => ({ error: "unavailable" }));
      if (isFailed(res)) return setMsg(res.error === "limited" ? s.limited : s.paused);
      if (!res.items.length) return setMsg(s.importNone);
      const pasted = pastedPlan(res.items, s.untitled, start);
      if (!pasted) return setMsg(s.importNone);
      setPreview({ plan: pasted.plan, warnings: pasted.noTerm ? [fill(s.pasteNoTerm, { term: tn(start) })] : [], fromLink: false, label: s.importH });
    } finally {
      setBusy(false);
    }
  }

  const cancel = () => setPreview(null);
  return { preview, msg, busy, fromTemplate, fromImport, cancel };
}

/** The plan in the address (/plan/import#v1.…), read in the browser only: null while reading, "none" when there is none. */
export function useLinkPlan(untitled: string) {
  const [plan, setPlan] = useState<Plan | null | "none">(null);
  useEffect(() => {
    void decode();
    async function decode() {
      const p = location.hash.length > 4 ? await readImport(location.hash.slice(1)) : null;
      setPlan(p ? { ...asCopy(p), title: p.title || untitled } : "none"); // SHR-03
    }
  }, [untitled]);
  return plan;
}

/**
 * The preview's check (validate_plan) and its Add button: `checked` null while it runs, `findings` what it found (empty
 * until it answers), `add` calls `onAdd` and stays `adding` while a promise from it is open. `plan` must be stable.
 */
export function usePreview(plan: Plan, onAdd: () => unknown) {
  const [checked, setChecked] = useState<Checked | "failed" | null>(null);
  const [adding, setAdding] = useState(false); // signed in, it goes to the account first (create_plan, then grades)
  useEffect(() => {
    void checkPlan(stripGrades(plan)).then((r) => setChecked(isFailed(r) ? "failed" : r), () => setChecked("failed"));
  }, [plan]);
  const findings = previewFindings(checked === "failed" ? null : checked);
  function add() {
    const r = onAdd();
    if (r instanceof Promise) {
      setAdding(true);
      void r.finally(() => setAdding(false));
    }
  }
  return { checked, findings, adding, add };
}
