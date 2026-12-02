"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  addTerms,
  backup,
  canRedo,
  canUndo,
  cleanPlan,
  DELETED_KEY,
  commit,
  importToAccount,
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
  type PostTool,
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
import { BTN, BTN_PRIMARY, FIELD, fill, type Info, issueText, plural, type S, SELECT, termName } from "./shared";

const INFO_KEY = "plan-courses"; // course titles and slots, so a plan still reads well offline
const isFailed = (x: unknown): x is Failed => !!x && typeof x === "object" && "error" in x;
export type Check = { result: Checked | null; state: "idle" | "busy" | "paused" | "offline" | "limited" };

/** Starts the student can pick: the next autumn and spring terms from today. */
function starts(now: Date): string[] {
  const first = defaultStart(now);
  const out: string[] = [];
  for (let n = 0; out.length < 5; n++) {
    const t = addTerms(first, n);
    if (t.endsWith("autumn") || t.endsWith("spring")) out.push(t);
  }
  return out;
}

/** The planner (PLAN-01…12): plan store, undo/redo, checks, start options and export. `mode="import"`: /plan/import. */
export default function Planner({ s, locale, mode, onReady }: { s: S; locale: "en" | "da"; mode: "plan" | "import"; onReady?: () => void }) {
  const [store, setStore] = useState<Store | null>(null);
  const [flags, setFlags] = useState({ unreadable: false, saveFailed: false, frozen: false, newer: false, addFailed: false });
  const [info, setInfo] = useState<Info>({});
  const [starting, setStarting] = useState(false);
  const [check, setCheck] = useState<Check>({ result: null, state: "idle" });
  const [online, setOnline] = useState(0); // bumps when the browser comes back online: run the checks again
  const [said, say] = useState(""); // the live region: what an action just did (moves, removals, fixes)
  const fetched = useRef(new Set<string>());
  const focusTitle = useRef(false);
  const claimTitle = () => {
    const want = focusTitle.current;
    focusTitle.current = false;
    return want;
  };
  const seq = useRef(0);
  const prefix = locale === "da" ? "/da" : "";
  const tn = useCallback((t: string) => termName(t, locale), [locale]);

  // Load the plans and the course cache (localStorage is only readable after hydration); follow other tabs.
  useEffect(() => {
    const { store: loaded, unreadable, newer } = loadStore(localStorage);
    setStore(loaded); // eslint-disable-line react-hooks/set-state-in-effect
    // Saved by a newer planner: read-only here (no saves at all), so that version's data survives this one.
    setFlags((f) => ({ ...f, unreadable: unreadable && !newer, frozen: newer, newer }));
    onReady?.();
    try {
      setInfo(JSON.parse(localStorage.getItem(INFO_KEY) ?? "{}") ?? {});
    } catch {
      // a broken cache is only a cache
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      const next = parseStore(e.newValue);
      // Another tab wrote something this version can't fully read (a newer planner, say): take nothing from it and
      // stop saving here, or the next save would overwrite it.
      if (next.unreadable || next.dropped) setFlags((f) => ({ ...f, frozen: true }));
      else setStore(next.store);
    };
    const onOnline = () => setOnline((n) => n + 1);
    addEventListener("storage", onStorage);
    addEventListener("online", onOnline);
    return () => {
      removeEventListener("storage", onStorage);
      removeEventListener("online", onOnline);
    };
  }, [onReady]);

  useEffect(() => {
    if (store && !flags.frozen) setFlags((f) => ({ ...f, saveFailed: !saveStore(localStorage, store) })); // eslint-disable-line react-hooks/set-state-in-effect
  }, [store, flags.frozen]);

  const active = store?.plans.find((p) => p.id === store.active) ?? null;
  const plan = active ? current(active) : null;
  // Grades stay in this browser: everything posted to the server is the plan without them (PLAN-01, PLAN-03).
  const shared = useMemo(() => (plan ? stripGrades(plan) : null), [plan]);
  const sharedKey = shared ? JSON.stringify(shared) : "";

  // Course details for codes we don't know yet (once per code per visit).
  const missing = plan ? [...new Set(plan.items.map((i) => i.code))].filter((c) => !info[c]).join(",") : "";
  useEffect(() => {
    const list = missing.split(",").filter((c) => c && !fetched.current.has(c));
    if (!list.length) return;
    list.forEach((c) => fetched.current.add(c));
    void courseInfo(list).then(
      (res) => {
        if (isFailed(res)) {
          list.forEach((c) => fetched.current.delete(c));
          return;
        }
        setInfo((old) => {
          const next = { ...old, ...Object.fromEntries(res.map((c) => [c.code, c])) };
          try {
            localStorage.setItem(INFO_KEY, JSON.stringify(Object.fromEntries(Object.entries(next).slice(-300))));
          } catch {
            // cache only
          }
          return next;
        });
      },
      () => list.forEach((c) => fetched.current.delete(c)),
    );
  }, [missing, online]);

  // PLAN-05: validate_plan after every change, debounced; a stale answer is dropped.
  useEffect(() => {
    if (!sharedKey) return;
    const id = ++seq.current;
    setCheck((c) => ({ ...c, state: "busy" })); // eslint-disable-line react-hooks/set-state-in-effect
    const timer = setTimeout(async () => {
      const res = await checkPlan(JSON.parse(sharedKey)).catch((): Failed => ({ error: "unavailable" }));
      if (id !== seq.current) return;
      if (!isFailed(res)) setCheck({ result: res, state: "idle" });
      else if (res.error === "limited") setCheck((c) => ({ ...c, state: "limited" }));
      else setCheck((c) => ({ ...c, state: navigator.onLine ? "paused" : "offline" }));
    }, 400);
    return () => clearTimeout(timer);
  }, [sharedKey, online]);

  const setActive = useCallback((fn: (p: LocalPlan) => LocalPlan) => {
    setStore((st) => (st ? { ...st, plans: st.plans.map((p) => (p.id === st.active ? fn(p) : p)) } : st));
  }, []);
  const edit = useCallback((fn: (p: Plan) => Plan, label: string) => setActive((p) => commit(p, fn(current(p)), label, Date.now())), [setActive]);

  /** Adds a plan and saves it at once. False (and an error on screen) when the browser won't store it. */
  function addPlan(p: Plan, label: string): boolean {
    if (!store || store.plans.length >= MAX_PLANS) return false;
    if (flags.frozen) {
      setFlags((f) => ({ ...f, addFailed: true }));
      return false;
    }
    const local = newLocal(p, crypto.randomUUID(), label, Date.now());
    const next = { ...store, active: local.id, plans: [...store.plans, local] };
    if (!saveStore(localStorage, next)) {
      setFlags((f) => ({ ...f, addFailed: true }));
      return false;
    }
    setFlags((f) => ({ ...f, addFailed: false }));
    focusTitle.current = true;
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

  if (!store) return null; // the loader's placeholder stays until here

  const note = (text: string) => <p className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">{text}</p>;
  const notes = (
    <div role="status">
      {flags.unreadable && note(s.unreadable)}
      {flags.newer ? note(s.newerStore) : flags.frozen && note(s.otherTab)}
      {flags.saveFailed && note(s.saveFailed)}
      {flags.addFailed && !flags.frozen && note(s.saveError)}
    </div>
  );

  if (mode === "import") return <ImportLink s={s} locale={locale} tn={tn} prefix={prefix} full={store.plans.length >= MAX_PLANS} onAdd={addPlan} notes={notes} />;

  // PLAN-01: a signed-in student chooses, per local plan, to import it into the account or discard it.
  const account = !flags.frozen && (
    <AccountImport
      s={s}
      plans={store.plans}
      onLink={(id, accountId) => setStore((st) => (st ? { ...st, plans: st.plans.map((p) => (p.id === id ? { ...p, account_id: accountId } : p)) } : st))}
      onRemove={(id) => setStore((st) => (st ? { ...st, plans: st.plans.filter((p) => p.id !== id), active: st.active === id ? (st.plans.find((p) => p.id !== id)?.id ?? null) : st.active } : st))}
      onDiscard={() => backup(localStorage, JSON.stringify(store), DELETED_KEY)}
    />
  );

  // `account` keeps its place in both views, so its message survives importing the last plan.
  if (!active || !plan || starting) {
    return (
      <>
        {account}
        {notes}
        <Start s={s} locale={locale} tn={tn} prefix={prefix} full={store.plans.length >= MAX_PLANS} onCreate={addPlan} onCancel={active ? () => setStarting(false) : undefined} />
      </>
    );
  }

  return (
    <>
      {account}
      <div className="mt-6">
        {notes}
        <p aria-live="polite" className="sr-only">
          {said}
        </p>
        <Toolbar s={s} store={store} active={active} plan={plan} prefix={prefix} claimTitle={claimTitle} setStore={setStore} setActive={setActive} edit={edit} onNew={() => setStarting(true)} />
        <Board s={s} locale={locale} plan={plan} local={active} info={info} setInfo={setInfo} check={check} edit={edit} say={say} setView={(v) => setActive((p) => ({ ...p, ...v }))} tn={tn} />
      </div>
    </>
  );
}

/** A same-origin POST with the session cookie; the parsed answer, or null when it failed. */
const postJson: PostTool = async (path, body) => {
  try {
    const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
};

/**
 * Signed in with plans in this browser (PLAN-01): per plan, "Import as new plan" (create_plan from the plan without
 * grades, then one edit_plan that puts the grades back: lib/plan.ts importToAccount) or "Discard". Nothing happens
 * without a click; the local copy is removed only after the account has the whole plan. Once the account plan exists
 * its id stays on the local plan, so a retry never creates a second one. One action at a time (no double import).
 */
function AccountImport({
  s,
  plans,
  onLink,
  onRemove,
  onDiscard,
}: {
  s: S;
  plans: LocalPlan[];
  onLink: (id: string, accountId: string) => void;
  onRemove: (id: string) => void;
  onDiscard: () => void;
}) {
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { user: unknown } | null) => setSignedIn(!!b?.user))
      .catch(() => setSignedIn(false));
  }, []);
  if (!signedIn || (plans.length === 0 && !msg)) return null;

  async function importPlan(p: LocalPlan) {
    const title = current(p).title || s.untitled;
    setBusy(true);
    const { accountId, done } = await importToAccount(p, title, postJson);
    setBusy(false);
    setMsg(fill(done ? s.imported : s.importFailed, { title }));
    if (done) onRemove(p.id);
    else if (accountId) onLink(p.id, accountId); // a retry only sends the grades again

  }

  function discard(p: LocalPlan) {
    const title = current(p).title || s.untitled;
    if (!confirm(fill(s.discardConfirm, { title }))) return;
    onDiscard(); // the last discarded plan can still be recovered by hand, like a deleted one
    onRemove(p.id);
  }

  return (
    <section className="mt-6 rounded-lg border bg-card p-4">
      {plans.length > 0 && (
        <>
          <h2 className="text-body font-semibold">
            {s.accountH}
          </h2>
          <p className="mt-1 text-caption font-normal text-muted-foreground">{s.accountLead}</p>
          <ul className="mt-3 flex flex-col gap-2">
            {plans.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2">
                <span className="mr-auto min-w-0 [overflow-wrap:anywhere]">{current(p).title || s.untitled}</span>
                <button type="button" className={BTN} disabled={busy} onClick={() => importPlan(p)}>
                  {s.importToAccount}
                </button>
                <button type="button" className={BTN} disabled={busy} onClick={() => discard(p)}>
                  {s.discard}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p role="status" className="mt-2 text-caption font-normal empty:hidden">
        {msg}
      </p>
    </section>
  );
}

/** Plan name and undo/redo/history always; switcher, settings and export under "Plan options" on phones. */
function Toolbar({
  s,
  store,
  active,
  plan,
  prefix,
  claimTitle,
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
  claimTitle: () => boolean;
  setStore: (st: Store) => void;
  setActive: (fn: (p: LocalPlan) => LocalPlan) => void;
  edit: (fn: (p: Plan) => Plan, label: string) => void;
  onNew: () => void;
}) {
  const [title, setTitle] = useState(plan.title);
  const [link, setLink] = useState<{ url: string; msg: string } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [options, setOptions] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => {
    setTitle(plan.title); // eslint-disable-line react-hooks/set-state-in-effect
    setLink(null); // a link is for the version it was made from
  }, [plan.title, active.id, active.cursor]);
  useEffect(() => {
    if (claimTitle()) heading.current?.focus(); // a new plan was just added: start from its name
  }, [active.id, claimTitle]);

  function rename() {
    const next = title.trim().slice(0, 120);
    if (next && next !== plan.title) edit((p) => ({ ...p, title: next }), `“${next}”`);
    else setTitle(plan.title);
  }

  async function copyLink() {
    setLinkBusy(true);
    const res = await planLink(stripGrades(plan)).catch((): Failed => ({ error: "unavailable" }));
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
    // PLAN-01: exported JSON never includes grades.
    const blob = new Blob([JSON.stringify(stripGrades(plan), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${(plan.title || "plan").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "plan"}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function remove() {
    if (!confirm(fill(s.deleteConfirm, { title: plan.title || s.untitled }))) return;
    backup(localStorage, JSON.stringify(store), DELETED_KEY); // the last deletion can still be recovered by hand
    const plans = store.plans.filter((p) => p.id !== active.id);
    setStore({ ...store, plans, active: plans[0]?.id ?? null });
  }

  const versions = active.versions;
  return (
    <div className="flex flex-col gap-4 border-b pb-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 ref={heading} tabIndex={-1} className="mr-auto min-w-0 text-h2 outline-none [overflow-wrap:anywhere]">
          {plan.title || s.untitled}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={BTN} onClick={() => setActive(undo)} disabled={!canUndo(active)} aria-keyshortcuts="Control+Z Meta+Z">
            <span aria-hidden>↶</span> {s.undo}
          </button>
          <button type="button" className={BTN} onClick={() => setActive(redo)} disabled={!canRedo(active)} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z">
            <span aria-hidden>↷</span> {s.redo}
          </button>
          <button type="button" className={BTN} popoverTarget={`${id}-history`}>
            {s.history}
          </button>
          <button type="button" className={`${BTN} lg:hidden`} aria-expanded={options} aria-controls={`${id}-options`} onClick={() => setOptions(!options)}>
            {s.planOptions} <span aria-hidden>{options ? "−" : "+"}</span>
          </button>
        </div>
      </div>
      {/* A native popover: Escape and a click outside close it, and it sits above the page, not over the buttons. */}
      <div id={`${id}-history`} popover="auto" className="m-auto max-h-[70vh] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border bg-popover p-2 text-popover-foreground backdrop:bg-black/30">
        <p className="label-mono px-2 py-1 text-muted-foreground">{s.history}</p>
        <ol>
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
      </div>
      <div id={`${id}-options`} className={`${options ? "flex" : "hidden"} flex-col gap-4 lg:flex`}>
        <div className="flex flex-wrap items-end gap-3">
          {store.plans.length > 1 && (
            <label className="flex min-w-0 flex-col gap-1">
              <span className="label-mono text-muted-foreground">{s.plans}</span>
              <select className={`${SELECT} h-11 max-w-64`} value={active.id} title={plan.title || s.untitled} onChange={(e) => setStore({ ...store, active: e.target.value })}>
                {store.plans.map((p) => (
                  <option key={p.id} value={p.id} title={current(p).title || s.untitled}>
                    {current(p).title || s.untitled}
                  </option>
                ))}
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
            <select className={`${SELECT} h-11`} value={plan.ects_target} onChange={(e) => edit((p) => ({ ...p, ects_target: Number(e.target.value) }), `ECTS ${e.target.value}`)}>
              {[...new Set([20, 22.5, 25, 27.5, 30, 32.5, 35, plan.ects_target])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
      {/* PLAN-01: said once a plan exists, every visit. */}
      <p className="flex gap-2 text-caption font-normal text-muted-foreground">
        <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-warning" />
        {s.saved}
      </p>
    </div>
  );
}

/** First visit and "New plan": from a programme template, blank, or an import (ACC-01: always a new plan). */
function Start({ s, locale, tn, prefix, full, onCreate, onCancel }: { s: S; locale: "en" | "da"; tn: (t: string) => string; prefix: string; full: boolean; onCreate: (p: Plan, label: string) => boolean; onCancel?: () => void }) {
  const options = useMemo(() => starts(new Date()), []);
  const [list, setList] = useState<Template[] | "failed" | null>(null);
  const [tpl, setTpl] = useState("");
  const [tplStart, setTplStart] = useState(options.find((t) => t.endsWith("autumn")) ?? options[0]);
  const [blankStart, setBlankStart] = useState(options[0]);
  const [blankTitle, setBlankTitle] = useState("");
  const [preview, setPreview] = useState<{ plan: Plan; warnings: string[]; fromLink: boolean; label: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [file, setFile] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileId = useId();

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
        locale={locale}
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
  const picked = list && list !== "failed" ? list.find((x) => x.id === tpl) : undefined;
  // The card appears only when there is something to show (templates, or the paused message): never while loading, so the empty case (production until a human approves one) does not move.
  const showCard = list === "failed" || (Array.isArray(list) && list.length > 0);
  return (
    <section aria-labelledby="start-h" className="mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="start-h" className="text-[1.375rem] font-semibold leading-tight">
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
      {full && note(s.full)}
      <div className={`mt-6 grid gap-4 ${showCard ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {showCard && (
          <div className={card}>
            <h3 className="font-semibold">{s.fromTemplate}</h3>
            <p className="text-caption font-normal text-muted-foreground">{s.fromTemplateHint}</p>
            {list === "failed" || !list ? (
              <p className="text-caption font-normal">{s.paused}</p>
            ) : (
              <>
                <label className="flex flex-col gap-1">
                  <span className="label-mono text-muted-foreground">{s.programme}</span>
                  <select className={`${SELECT} h-11 w-full`} value={tpl} onChange={(e) => setTpl(e.target.value)} title={picked?.title}>
                    {list.map((t) => (
                      <option key={t.id} value={t.id} title={t.title}>
                        {t.programme ?? t.title}
                      </option>
                    ))}
                  </select>
                </label>
                {picked && (
                  <p className="text-caption font-normal text-muted-foreground">
                    <span className="text-foreground [overflow-wrap:anywhere]">{picked.title}</span>
                    <br />
                    {fill(s.templateMeta, { n: picked.items, ects: picked.ects, s: picked.suggested })}
                  </p>
                )}
                <TermSelect s={s} tn={tn} options={options} value={tplStart} onChange={setTplStart} />
                <button type="button" className={`${BTN_PRIMARY} mt-auto`} onClick={fromTemplate} disabled={busy || full || !tpl}>
                  {s.preview}
                </button>
              </>
            )}
          </div>
        )}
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
            <span className="text-caption font-normal text-muted-foreground">{s.pastePrivacy}</span>
            <textarea ref={box} rows={4} maxLength={20000} aria-label={s.importLabel} className="mt-1 w-full rounded-md border border-input bg-card px-3 py-2 text-caption text-card-foreground focus-visible:border-ring" />
          </label>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <input
              id={fileId}
              type="file"
              accept="application/json,.json"
              className="peer sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                setFile(f?.name ?? "");
                if (f && f.size < 200_000) void fromImport(await f.text());
              }}
            />
            <label htmlFor={fileId} className={`${BTN} cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-ring`}>
              {s.chooseFile}
            </label>
            <span className="min-w-0 truncate text-caption font-normal text-muted-foreground">{file || s.noFile}</span>
          </div>
          <button type="button" className={`${BTN} mt-auto h-11 text-body`} onClick={() => fromImport(box.current?.value ?? "")} disabled={busy || full}>
            {s.preview}
          </button>
        </div>
      </div>
      <p aria-live="polite" className="mt-3 min-h-5 text-caption font-normal">
        {busy ? s.checking : msg}
      </p>
      <p className="flex min-h-11 flex-wrap items-center gap-x-1.5 text-caption font-normal text-muted-foreground">
        {s.assistant}
        <a href={`${prefix}/connect`} className="text-link underline">
          {s.assistantLink}
        </a>
      </p>
    </section>
  );
}

const note = (text: string) => <p className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">{text}</p>;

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
  locale,
  tn,
  plan,
  warnings,
  fromLink,
  full,
  onAdd,
  onCancel,
}: {
  s: S;
  locale: "en" | "da";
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
    void checkPlan(stripGrades(plan)).then((r) => setChecked(isFailed(r) ? "failed" : r), () => setChecked("failed"));
  }, [plan]);
  const terms = [...new Set(plan.items.map((i) => i.start_term))].sort((a, b) => ordinal(a) - ordinal(b));
  const found = checked && checked !== "failed" ? checked.issues.filter((i) => i.severity !== "info") : [];
  const errors = found.filter((i) => i.severity === "error").length;
  return (
    <section aria-labelledby="preview-h" className="mt-8 rounded-lg border bg-card p-5 text-card-foreground">
      <p className="label-mono text-muted-foreground">{s.previewH}</p>
      {fromLink && (
        <p className="mt-3 flex gap-2 rounded-md border border-dashed px-3 py-2 text-caption font-normal">
          <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-warning" />
          {s.fromLink}
        </p>
      )}
      <h2 id="preview-h" className="mt-3 text-h2 [overflow-wrap:anywhere]">
        {plan.title || s.untitled}
      </h2>
      <p className="mt-1 text-muted-foreground">{fill(s.previewMeta, { courses: plural(s, "courses", plan.items.length), terms: plural(s, "terms", terms.length) })}</p>
      <div className="mt-2 text-caption font-normal" aria-live="polite">
        {checked === null ? (
          s.checking
        ) : checked === "failed" ? (
          s.previewUnchecked
        ) : found.length ? (
          <>
            <p>{fill(s.previewIssues, { problems: plural(s, "problems", errors), warnings: plural(s, "warnings", found.length - errors) })}</p>
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {found.slice(0, 5).map((i, n) => (
                <li key={n} className="[overflow-wrap:anywhere]">
                  {issueText(s, locale, tn, i)}
                </li>
              ))}
            </ul>
          </>
        ) : (
          s.previewNoIssues
        )}
      </div>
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
      {full && note(s.full)}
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
function ImportLink({ s, locale, tn, prefix, full, onAdd, notes }: { s: S; locale: "en" | "da"; tn: (t: string) => string; prefix: string; full: boolean; onAdd: (p: Plan, label: string) => boolean; notes: React.ReactNode }) {
  const [plan, setPlan] = useState<Plan | null | "none">(null);
  const router = useRouter();
  useEffect(() => {
    void decode();
    async function decode() {
      const p = location.hash.length > 4 ? await readImport(location.hash.slice(1)) : null;
      setPlan(p ? { ...p, title: p.title || s.untitled } : "none");
    }
  }, [s.untitled]);
  if (plan === null) return <p className="mt-6 min-h-96 text-muted-foreground">{s.loading}</p>;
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
        locale={locale}
        tn={tn}
        plan={plan}
        warnings={[]}
        fromLink
        full={full}
        onAdd={() => {
          // Only once it is really saved: on a failure the error above says so and the page stays.
          if (onAdd(plan, s.importH)) router.push(`${prefix}/plan`);
        }}
      />
      <a href={`${prefix}/plan`} className="mt-4 inline-flex min-h-11 items-center text-caption text-link underline">
        {s.openPlanner}
      </a>
    </>
  );
}
