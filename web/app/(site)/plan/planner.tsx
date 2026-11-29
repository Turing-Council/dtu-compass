"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addTerms,
  canRedo,
  canUndo,
  cleanPlan,
  commit,
  current,
  defaultStart,
  KEY,
  type LocalPlan,
  loadStore,
  MAX_PLANS,
  newLocal,
  ordinal,
  parseStore,
  type Plan,
  readImport,
  redo,
  restore,
  saveStore,
  type Store,
  stripGrades,
  undo,
} from "@/lib/plan";
import { type Checked, checkPlan, courseInfo, type Failed, parsePaste, planLink, type Template, templatePlan, templates } from "./actions";
import { Board } from "./board";
import { BTN, BTN_PRIMARY, FIELD, fill, type Info, type S, SELECT, termName } from "./shared";

const INFO_KEY = "plan-courses"; // course titles and slots, so a plan still reads well offline
const isFailed = (x: unknown): x is Failed => !!x && typeof x === "object" && "error" in x;
export type Check = { result: Checked | null; state: "idle" | "busy" | "paused" | "offline" | "limited" };

/** Starts the student can pick: the next autumn and spring terms from today. */
function starts(now: Date): string[] {
  const first = defaultStart(now);
  const out: string[] = [];
  for (let n = ordinal(first); out.length < 5; n++) {
    const t = addTerms(first, n - ordinal(first));
    if (t.endsWith("autumn") || t.endsWith("spring")) out.push(t);
  }
  return out;
}

/** The planner (PLAN-01…12): plan store, undo/redo, checks, start options and export. `mode="import"`: /plan/import. */
export default function Planner({ s, locale, mode }: { s: S; locale: "en" | "da"; mode: "plan" | "import" }) {
  const [store, setStore] = useState<Store | null>(null);
  const [flags, setFlags] = useState({ unreadable: false, saveFailed: false });
  const [info, setInfo] = useState<Info>({});
  const [starting, setStarting] = useState(false);
  const [check, setCheck] = useState<Check>({ result: null, state: "idle" });
  const [online, setOnline] = useState(0); // bumps when the browser comes back online: run the checks again
  const fetched = useRef(new Set<string>());
  const seq = useRef(0);
  const prefix = locale === "da" ? "/da" : "";
  const tn = useCallback((t: string) => termName(t, locale), [locale]);

  // Load the plans and the course cache (localStorage is only readable after hydration); follow other tabs.
  useEffect(() => {
    const { store: loaded, unreadable } = loadStore(localStorage);
    setStore(loaded); // eslint-disable-line react-hooks/set-state-in-effect
    setFlags((f) => ({ ...f, unreadable }));
    try {
      setInfo(JSON.parse(localStorage.getItem(INFO_KEY) ?? "{}") ?? {});
    } catch {
      // a broken cache is only a cache
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) setStore(parseStore(e.newValue).store);
    };
    const onOnline = () => setOnline((n) => n + 1);
    addEventListener("storage", onStorage);
    addEventListener("online", onOnline);
    return () => {
      removeEventListener("storage", onStorage);
      removeEventListener("online", onOnline);
    };
  }, []);

  useEffect(() => {
    if (store) setFlags((f) => ({ ...f, saveFailed: !saveStore(localStorage, store) })); // eslint-disable-line react-hooks/set-state-in-effect
  }, [store]);

  const active = store?.plans.find((p) => p.id === store.active) ?? null;
  const plan = active ? current(active) : null;
  const planKey = plan ? JSON.stringify(plan) : "";

  // Course details for codes we don't know yet (once per code per visit).
  const missing = plan ? [...new Set(plan.items.map((i) => i.code))].filter((c) => !info[c]).join(",") : "";
  useEffect(() => {
    const list = missing.split(",").filter((c) => c && !fetched.current.has(c));
    if (!list.length) return;
    list.forEach((c) => fetched.current.add(c));
    void courseInfo(list).then((res) => {
      if (isFailed(res)) {
        list.forEach((c) => fetched.current.delete(c));
        return;
      }
      setInfo((old) => {
        const next = { ...old, ...Object.fromEntries(res.map((c) => [c.code, c])) };
        try {
          const entries = Object.entries(next).slice(-300);
          localStorage.setItem(INFO_KEY, JSON.stringify(Object.fromEntries(entries)));
        } catch {
          // cache only
        }
        return next;
      });
    }, () => list.forEach((c) => fetched.current.delete(c)));
  }, [missing, online]);

  // PLAN-05: validate_plan after every change, debounced; a stale answer is dropped.
  useEffect(() => {
    if (!planKey) return;
    const id = ++seq.current;
    setCheck((c) => ({ ...c, state: "busy" })); // eslint-disable-line react-hooks/set-state-in-effect
    const timer = setTimeout(async () => {
      const res = await checkPlan(JSON.parse(planKey)).catch((): Failed => ({ error: "unavailable" }));
      if (id !== seq.current) return;
      if (!isFailed(res)) setCheck({ result: res, state: "idle" });
      else if (res.error === "limited") setCheck((c) => ({ ...c, state: "limited" }));
      else setCheck((c) => ({ ...c, state: navigator.onLine ? "paused" : "offline" }));
    }, 400);
    return () => clearTimeout(timer);
  }, [planKey, online]);

  const setActive = useCallback((fn: (p: LocalPlan) => LocalPlan) => {
    setStore((st) => (st ? { ...st, plans: st.plans.map((p) => (p.id === st.active ? fn(p) : p)) } : st));
  }, []);
  const edit = useCallback((fn: (p: Plan) => Plan, label: string) => setActive((p) => commit(p, fn(current(p)), label, Date.now())), [setActive]);

  function addPlan(p: Plan, label: string): boolean {
    if (!store || store.plans.length >= MAX_PLANS) return false;
    const local = newLocal(p, crypto.randomUUID(), label, Date.now());
    const next = { ...store, active: local.id, plans: [...store.plans, local] };
    saveStore(localStorage, next); // now, not after the render: /plan/import navigates away right after
    setStore(next);
    setStarting(false);
    return true;
  }

  // Undo / redo from the keyboard, except while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      setActive(e.shiftKey ? redo : undo);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [setActive]);

  if (!store) return <p className="mt-6 text-muted-foreground">{s.loading}</p>;

  const notes = (
    <>
      {flags.unreadable && <p className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">{s.unreadable}</p>}
      {flags.saveFailed && <p className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">{s.saveFailed}</p>}
    </>
  );

  if (mode === "import") return <ImportLink s={s} tn={tn} prefix={prefix} full={store.plans.length >= MAX_PLANS} onAdd={addPlan} notes={notes} />;

  if (!active || !plan || starting) {
    return (
      <>
        {notes}
        <Start s={s} tn={tn} full={store.plans.length >= MAX_PLANS} onCreate={addPlan} onCancel={active ? () => setStarting(false) : undefined} />
      </>
    );
  }

  return (
    <div className="mt-6">
      {notes}
      {/* PLAN-01: said once a plan exists, every visit. */}
      <p className="mb-5 flex gap-2 rounded-md border px-4 py-3 text-caption font-normal">
        <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-warning" />
        {s.saved}
      </p>
      <Toolbar s={s} store={store} active={active} plan={plan} prefix={prefix} setStore={setStore} setActive={setActive} edit={edit} onNew={() => setStarting(true)} />
      <Board s={s} locale={locale} plan={plan} local={active} info={info} setInfo={setInfo} check={check} edit={edit} setView={(v) => setActive((p) => ({ ...p, ...v }))} tn={tn} />
    </div>
  );
}

/** Plan switcher, name, ECTS target, undo/redo, history and export. */
function Toolbar({
  s,
  store,
  active,
  plan,
  prefix,
  setStore,
  setActive,
  edit,
  onNew,
}: {
  s: S;
  store: Store;
  active: LocalPlan;
  plan: Plan;
  prefix: string;
  setStore: (st: Store) => void;
  setActive: (fn: (p: LocalPlan) => LocalPlan) => void;
  edit: (fn: (p: Plan) => Plan, label: string) => void;
  onNew: () => void;
}) {
  const [title, setTitle] = useState(plan.title);
  const [link, setLink] = useState<{ url: string; msg: string } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  useEffect(() => {
    setTitle(plan.title); // eslint-disable-line react-hooks/set-state-in-effect
    setLink(null); // a link is for the version it was made from
  }, [plan.title, active.id, active.cursor]);

  function rename() {
    const next = title.trim().slice(0, 120);
    if (next && next !== plan.title) edit((p) => ({ ...p, title: next }), `“${next}”`);
    else setTitle(plan.title);
  }

  async function copyLink() {
    setLinkBusy(true);
    const res = await planLink(plan).catch((): Failed => ({ error: "unavailable" }));
    setLinkBusy(false);
    if (isFailed(res) || !res.fragment) return setLink({ url: "", msg: s.linkFailed });
    const url = `${location.origin}${prefix}/plan/import#${res.fragment}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // the link is shown below to copy by hand
    }
    setLink({ url, msg: s.copied });
  }

  function download() {
    const blob = new Blob([JSON.stringify(stripGrades(plan), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(plan.title || "plan").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "plan"}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function remove() {
    if (!confirm(fill(s.deleteConfirm, { title: plan.title || s.untitled }))) return;
    const plans = store.plans.filter((p) => p.id !== active.id);
    setStore({ ...store, plans, active: plans[0]?.id ?? null });
  }

  const versions = active.versions;
  return (
    <div className="flex flex-col gap-4 border-b pb-5">
      <div className="flex flex-wrap items-end gap-3">
        {store.plans.length > 1 && (
          <label className="flex min-w-0 flex-col gap-1">
            <span className="label-mono text-muted-foreground">{s.plans}</span>
            <select className={`${SELECT} h-11 max-w-56`} value={active.id} onChange={(e) => setStore({ ...store, active: e.target.value })}>
              {store.plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {current(p).title || s.untitled}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
          <span className="label-mono text-muted-foreground">{s.planTitle}</span>
          <input
            className={`${FIELD} font-medium`}
            value={title}
            maxLength={120}
            placeholder={s.untitled}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={rename}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        </label>
        <label className="flex w-36 flex-col gap-1">
          <span className="label-mono text-muted-foreground">{s.target}</span>
          <select className={`${SELECT} h-11`} value={plan.ects_target} onChange={(e) => edit((p) => ({ ...p, ects_target: Number(e.target.value) }), `ECTS ${e.target.value}`)}>
            {[...new Set([20, 22.5, 25, 27.5, 30, 32.5, 35, plan.ects_target])].sort((a, b) => a - b).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={BTN} onClick={() => setActive(undo)} disabled={!canUndo(active)} aria-keyshortcuts="Control+Z Meta+Z">
          <span aria-hidden>↶</span> {s.undo}
        </button>
        <button type="button" className={BTN} onClick={() => setActive(redo)} disabled={!canRedo(active)} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z">
          <span aria-hidden>↷</span> {s.redo}
        </button>
        <details className="relative">
          <summary className={`${BTN} cursor-pointer list-none`}>{s.history}</summary>
          <ol className="absolute left-0 top-full z-30 mt-1 max-h-80 w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground">
            {versions
              .map((v, i) => [v, i] as const)
              .reverse()
              .map(([v, i]) => (
                <li key={i} className="flex min-h-11 items-center gap-3 border-b px-2 py-1 last:border-b-0">
                  <span className="min-w-0 flex-1 text-caption font-normal">
                    <span className="label-mono mr-2">{fill(s.version, { n: i + 1 })}</span>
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
        </details>
        <span className="mx-1 hidden h-6 border-l sm:block" />
        <button type="button" className={BTN} onClick={copyLink} disabled={linkBusy}>
          {s.copyLink}
        </button>
        <button type="button" className={BTN} onClick={download}>
          {s.download}
        </button>
        <span className="flex-1" />
        <button type="button" className={BTN} onClick={onNew} disabled={store.plans.length >= MAX_PLANS} title={store.plans.length >= MAX_PLANS ? s.full : undefined}>
          + {s.newPlan}
        </button>
        <button type="button" className={BTN} onClick={remove}>
          {s.deletePlan}
        </button>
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
  );
}

/** First visit and "New plan": from a programme template, blank, or an import (ACC-01: always a new plan). */
function Start({ s, tn, full, onCreate, onCancel }: { s: S; tn: (t: string) => string; full: boolean; onCreate: (p: Plan, label: string) => boolean; onCancel?: () => void }) {
  const options = useMemo(() => starts(new Date()), []);
  const [list, setList] = useState<Template[] | "failed" | null>(null);
  const [tpl, setTpl] = useState("");
  const [tplStart, setTplStart] = useState(options.find((t) => t.endsWith("autumn")) ?? options[0]);
  const [blankStart, setBlankStart] = useState(options[0]);
  const [blankTitle, setBlankTitle] = useState("");
  const [preview, setPreview] = useState<{ plan: Plan; warnings: string[]; fromLink: boolean; label: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    void templates().then(
      (res) => {
        setList(isFailed(res) ? "failed" : res);
        if (!isFailed(res) && res[0]) setTpl(res[0].id);
      },
      () => setList("failed"),
    );
  }, []);

  async function fromTemplate() {
    setBusy(true);
    setMsg("");
    const res = await templatePlan(tpl, tplStart).catch((): Failed => ({ error: "unavailable" }));
    setBusy(false);
    if (isFailed(res)) return setMsg(s.paused);
    setPreview({ plan: res.plan, warnings: [...res.warnings, ...res.itemWarnings], fromLink: false, label: res.title });
  }

  async function fromImport(text: string) {
    setBusy(true);
    setMsg("");
    try {
      const linked = await readImport(text);
      if (linked) return setPreview({ plan: { ...linked, title: linked.title || s.untitled }, warnings: [], fromLink: true, label: s.importH });
      const res = await parsePaste(text).catch((): Failed => ({ error: "unavailable" }));
      if (isFailed(res)) return setMsg(res.error === "limited" ? s.limited : s.paused);
      if (!res.items.length) return setMsg(s.importNone);
      const start = options[0];
      const terms = res.items.map((i) => i.term).filter((t): t is string => !!t).sort((a, b) => ordinal(a) - ordinal(b));
      const items = res.items.map((i, n) => ({ item_id: `i${n + 1}`, code: i.code, start_term: i.term ?? start, status: i.status, ...(i.grade != null ? { grade: i.grade } : {}) }));
      const plan = cleanPlan({ title: s.untitled, start_term: terms[0] ?? start, ects_target: 30, items });
      if (!plan) return setMsg(s.importNone);
      setPreview({ plan, warnings: res.items.some((i) => !i.term) ? [fill(s.pasteNoTerm, { term: tn(start) })] : [], fromLink: false, label: s.importH });
    } finally {
      setBusy(false);
    }
  }

  if (preview) {
    return (
      <Preview
        s={s}
        tn={tn}
        plan={preview.plan}
        warnings={preview.warnings}
        fromLink={preview.fromLink}
        full={full}
        onAdd={() => onCreate(preview.plan, preview.label)}
        onCancel={() => setPreview(null)}
      />
    );
  }

  const card = "flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-5 text-card-foreground";
  return (
    <section aria-labelledby="start-h" className="mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="start-h" className="text-h2">
            {s.startH}
          </h2>
          <p className="mt-1 text-muted-foreground">{s.startLead}</p>
        </div>
        {onCancel && (
          <button type="button" className={BTN} onClick={onCancel}>
            {s.cancel}
          </button>
        )}
      </div>
      {full && <p className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">{s.full}</p>}
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className={card}>
          <h3 className="font-semibold">{s.fromTemplate}</h3>
          <p className="text-caption font-normal text-muted-foreground">{s.fromTemplateHint}</p>
          {list === null ? (
            <p className="text-caption font-normal">{s.loading}</p>
          ) : list === "failed" || list.length === 0 ? (
            <p className="text-caption font-normal">{list === "failed" ? s.paused : s.noTemplates}</p>
          ) : (
            <>
              <label className="flex flex-col gap-1">
                <span className="label-mono text-muted-foreground">{s.programme}</span>
                <select className={`${SELECT} h-11`} value={tpl} onChange={(e) => setTpl(e.target.value)}>
                  {list.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.programme ? `${t.programme} · ${t.title}` : t.title}
                    </option>
                  ))}
                </select>
              </label>
              {(() => {
                const t = list.find((x) => x.id === tpl);
                return t && <p className="text-caption font-normal text-muted-foreground">{fill(s.templateMeta, { n: t.items, ects: t.ects, s: t.suggested })}</p>;
              })()}
              <TermSelect s={s} tn={tn} options={options} value={tplStart} onChange={setTplStart} />
              <button type="button" className={`${BTN_PRIMARY} mt-auto`} onClick={fromTemplate} disabled={busy || full || !tpl}>
                {s.preview}
              </button>
            </>
          )}
        </div>
        <form
          className={card}
          onSubmit={(e) => {
            e.preventDefault();
            onCreate({ title: blankTitle.trim() || s.untitled, programme: null, start_term: blankStart, ects_target: 30, items: [] }, s.create);
          }}
        >
          <h3 className="font-semibold">{s.blank}</h3>
          <p className="text-caption font-normal text-muted-foreground">{s.blankHint}</p>
          <label className="flex flex-col gap-1">
            <span className="label-mono text-muted-foreground">{s.planTitle}</span>
            <input className={FIELD} value={blankTitle} maxLength={120} placeholder={s.untitled} onChange={(e) => setBlankTitle(e.target.value)} />
          </label>
          <TermSelect s={s} tn={tn} options={options} value={blankStart} onChange={setBlankStart} />
          <button type="submit" className={`${BTN} mt-auto h-11 text-body`} disabled={full}>
            {s.blank}
          </button>
        </form>
        <div className={card}>
          <h3 className="font-semibold">{s.importH}</h3>
          <label className="flex flex-col gap-1">
            <span className="text-caption font-normal text-muted-foreground">{s.importHint}</span>
            <textarea ref={box} rows={4} maxLength={20000} aria-label={s.importLabel} className="mt-1 w-full rounded-md border border-input bg-card px-3 py-2 text-caption text-card-foreground focus-visible:border-ring" />
          </label>
          <label className="flex flex-col gap-1 text-caption font-normal text-muted-foreground">
            {s.importFile}
            <input
              type="file"
              accept="application/json,.json"
              className="text-caption file:mr-3 file:h-9 file:rounded-md file:border file:border-input file:bg-card file:px-3 file:text-foreground"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f && f.size < 200_000) void fromImport(await f.text());
              }}
            />
          </label>
          <button type="button" className={`${BTN} mt-auto h-11 text-body`} onClick={() => fromImport(box.current?.value ?? "")} disabled={busy || full}>
            {s.preview}
          </button>
        </div>
      </div>
      <p aria-live="polite" className="mt-3 min-h-5 text-caption font-normal">
        {busy ? s.checking : msg}
      </p>
    </section>
  );
}

function TermSelect({ s, tn, options, value, onChange }: { s: S; tn: (t: string) => string; options: string[]; value: string; onChange: (t: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="label-mono text-muted-foreground">{s.startTerm}</span>
      <select className={`${SELECT} h-11`} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((t) => (
          <option key={t} value={t}>
            {tn(t)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** What a plan from a template, a paste, a file or a link contains, checked, before it is added (ACC-01). */
function Preview({
  s,
  tn,
  plan,
  warnings,
  fromLink,
  full,
  onAdd,
  onCancel,
}: {
  s: S;
  tn: (t: string) => string;
  plan: Plan;
  warnings: string[];
  fromLink: boolean;
  full: boolean;
  onAdd: () => void;
  onCancel?: () => void;
}) {
  const [checked, setChecked] = useState<Checked | "failed" | null>(null);
  useEffect(() => {
    void checkPlan(plan).then((r) => setChecked(isFailed(r) ? "failed" : r), () => setChecked("failed"));
  }, [plan]);
  const terms = [...new Set(plan.items.map((i) => i.start_term))].sort((a, b) => ordinal(a) - ordinal(b));
  const count = (sev: string) => (checked && checked !== "failed" ? checked.issues.filter((i) => i.severity === sev).length : 0);
  return (
    <section aria-labelledby="preview-h" className="mt-8 rounded-lg border bg-card p-5 text-card-foreground">
      <p className="label-mono text-muted-foreground" id="preview-h">
        {s.previewH}
      </p>
      {fromLink && (
        <p className="mt-3 flex gap-2 rounded-md border border-dashed px-3 py-2 text-caption font-normal">
          <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-warning" />
          {s.fromLink}
        </p>
      )}
      <h2 className="mt-3 text-h2 [overflow-wrap:anywhere]">{plan.title || s.untitled}</h2>
      <p className="mt-1 text-muted-foreground">{fill(s.previewMeta, { n: plan.items.length, t: terms.length })}</p>
      <p className="mt-1 text-caption font-normal" aria-live="polite">
        {checked === null ? s.checking : checked === "failed" ? s.previewUnchecked : count("error") + count("warning") ? fill(s.previewIssues, { e: count("error"), w: count("warning") }) : s.previewNoIssues}
      </p>
      {warnings.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1">
          {warnings.map((w) => (
            <li key={w} className="flex gap-2 text-caption font-normal">
              <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-warning" />
              <span className="[overflow-wrap:anywhere]">{w}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
        {terms.map((t) => (
          <div key={t} className="contents">
            <dt className="label-mono text-muted-foreground">{tn(t)}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {plan.items
                .filter((i) => i.start_term === t)
                .map((i) => (
                  <span key={i.item_id} className={`label-mono rounded-sm border px-1.5 py-0.5 ${i.suggested ? "border-dashed" : ""}`} title={i.suggested ? s.suggested : undefined}>
                    {i.code}
                  </span>
                ))}
            </dd>
          </div>
        ))}
      </dl>
      {full && <p className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">{s.full}</p>}
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" className={BTN_PRIMARY} onClick={onAdd} disabled={full}>
          {s.addAsNew}
        </button>
        {onCancel && (
          <button type="button" className={`${BTN} h-11`} onClick={onCancel}>
            {s.cancel}
          </button>
        )}
      </div>
    </section>
  );
}

/** /plan/import#v1.…: the fragment is read here only (it never reaches a server), previewed, then added as a new plan. */
function ImportLink({ s, tn, prefix, full, onAdd, notes }: { s: S; tn: (t: string) => string; prefix: string; full: boolean; onAdd: (p: Plan, label: string) => boolean; notes: React.ReactNode }) {
  const [plan, setPlan] = useState<Plan | null | "none">(null);
  const router = useRouter();
  useEffect(() => {
    void decode();
    async function decode() {
      const p = location.hash.length > 4 ? await readImport(location.hash.slice(1)) : null;
      setPlan(p ? { ...p, title: p.title || s.untitled } : "none");
    }
  }, [s.untitled]);
  if (plan === null) return <p className="mt-6 text-muted-foreground">{s.loading}</p>;
  if (plan === "none") {
    return (
      <div className="mt-6">
        <p>{s.importEmptyHash}</p>
        <a href={`${prefix}/plan`} className={`${BTN} mt-4 h-11`}>
          {s.openPlanner}
        </a>
      </div>
    );
  }
  return (
    <>
      {notes}
      <Preview
        s={s}
        tn={tn}
        plan={plan}
        warnings={[]}
        fromLink
        full={full}
        onAdd={() => {
          if (onAdd(plan, s.importH)) router.push(`${prefix}/plan`);
        }}
      />
      <a href={`${prefix}/plan`} className="mt-4 inline-flex min-h-11 items-center text-caption text-link underline">
        {s.openPlanner}
      </a>
    </>
  );
}
