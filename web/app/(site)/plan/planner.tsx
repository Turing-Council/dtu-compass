"use client";

import { useRouter } from "next/navigation";
import { AssistantLauncher, type AssistantStrings } from "@/components/assistant-launcher";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Magnetic } from "@/components/motion/magnetic";
import { ProgressButton } from "@/components/motion/progress-button";
import { postJson } from "@/components/plan/api";
import { useAccountPlans } from "@/components/plan/use-account-plans";
import { useCourseInfo } from "@/components/plan/use-course-info";
import { useLocalPlans } from "@/components/plan/use-local-plans";
import { useOnline } from "@/components/plan/use-online";
import { usePlanCheck } from "@/components/plan/use-plan-check";
import { useSetupSteps } from "@/components/plan/use-setup-steps";
import { useUndoKeys } from "@/components/plan/use-undo-keys";
import {
  canUndo,
  commit,
  importToAccount,
  current,
  defaultStart,
  type LocalPlan,
  MAX_PLANS,
  newLocal,
  nextOfferedTerm,
  type Plan,
  planChoices,
  readImport,
  saveStore,
  stripGrades,
  undo,
} from "@/lib/plan";
import { type Checked, checkPlan, type Failed, parsePaste, type Template, templatePlan, templates } from "./actions";
import { Board } from "./board";
import { ProgrammeFields, ProgressCard } from "./programme";
import type { Programme } from "@/lib/programme";
import { Setup } from "./setup";
import { type Check, previewFindings } from "@/lib/plan-checks";
import { addCourseChange } from "@/lib/plan-changes";
import { blankPlan, blankStart as startFor, exampleInfo, examplePlan, pastedPlan, planTerms, startOptions } from "@/lib/plan-new";
import { fill, issueText, planNotes, plural, type S, termName } from "@/lib/plan-text";
import { BTN, BTN_PRIMARY, FIELD, SELECT } from "./shared";
import EXAMPLE from "@/lib/example-plan.json";
import { AccountImport } from "./account-import";
import { LINK_BTN, Toolbar } from "./toolbar";

const isFailed = (x: unknown): x is Failed => !!x && typeof x === "object" && "error" in x;

export type { Check };

/** The planner (PLAN-01…12): plan store, undo/redo, checks, start options and export. `mode="import"`: /plan/import. */
export default function Planner({ s, a: as, locale, mode, programmes, onReady }: { s: S; a?: AssistantStrings; locale: "en" | "da"; mode: "plan" | "import"; programmes: Programme[]; onReady?: () => void }) {
  const [starting, setStarting] = useState(false);
  const [said, say] = useState(""); // the live region: what an action just did (moves, removals, fixes)
  const area = useRef<HTMLDivElement>(null);
  const creating = useRef(false);
  const focusTitle = useRef(false);
  const claimTitle = () => {
    const want = focusTitle.current;
    focusTitle.current = false;
    return want;
  };
  const prefix = locale === "da" ? "/da" : "";
  const tn = useCallback((t: string) => termName(t, locale), [locale]);
  const closeStart = useCallback(() => setStarting(false), []);

  const online = useOnline();
  const local = useLocalPlans(onReady);
  const { store, flags, setFlags, setStore } = local;
  const account = useAccountPlans({ s, mode, online, say, onOpened: closeStart });
  const { acct, open, setOpen, sync, setSync, dirty, load, loadAccount, leave } = account;
  const setup = useSetupSteps(acct, open);

  const inBrowser = store?.plans.find((p) => p.id === store.active) ?? null;
  const active = open?.local ?? inBrowser;
  const plan = active ? current(active) : null;
  const { info, addInfo } = useCourseInfo(plan, online);
  const { check, sharedKey } = usePlanCheck(plan, online);

  const isOpen = !!open;
  const setActive = useCallback(
    (fn: (p: LocalPlan) => LocalPlan) => {
      if (isOpen) account.update(fn);
      else local.update(fn);
    },
    [isOpen], // eslint-disable-line react-hooks/exhaustive-deps -- `update` only calls a state setter
  );
  const edit = useCallback((fn: (p: Plan) => Plan, label: string) => setActive((p) => commit(p, fn(current(p)), label, Date.now())), [setActive]);
  useUndoKeys(setActive);

  /** The switcher: a key from planChoices. */
  function pick(key: string) {
    if (!leave()) return;
    if (key.startsWith("acct:")) return void load(key.slice(5));
    account.close();
    local.activate(key);
  }

  /** Signed in, a new plan goes to the account (create_plan, then any grades, as an import does) and opens. */
  async function addToAccount(p: Plan, label: string): Promise<boolean> {
    if (creating.current || !leave()) return false; // a second click while the first is on its way
    creating.current = true;
    try {
      const { accountId, done } = await importToAccount(newLocal(p, "new", label, Date.now()), p.title || s.untitled, postJson);
      if (!accountId) {
        setSync({ id: null, state: "unavailable" });
        return false;
      }
      focusTitle.current = true;
      await loadAccount();
      await load(accountId);
      // The grades didn't make it: they wait on the open plan as an unsaved change and go with the next save.
      if (!done) setOpen((o) => (o?.a.id === accountId ? { ...o, local: commit(o.local, withGrades(current(o.local), p), label, Date.now()) } : o));
      return true;
    } finally {
      creating.current = false;
    }
  }

  /** Adds a plan and saves it at once. False (and an error on screen) when the browser won't store it. */
  function addPlan(p: Plan, label: string): boolean | Promise<boolean> {
    if (acct) return addToAccount(p, label);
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

  if (!store || acct === undefined) return null; // the loader's placeholder stays until here
  const full = acct ? acct.plans.length >= acct.max : store.plans.length >= MAX_PLANS;

  const note = (text: string) => <p className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">{text}</p>;
  const notes = (
    <div role="status">
      {planNotes(flags, sync, open?.a.id).map(
        (n, i) =>
          n && (
            <p key={i} className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">
              {s[n.key]}
              {n.signIn && (
                <>
                  {" "}
                  <a href={`/api/auth/login?return_to=${encodeURIComponent(location.pathname)}`} className="text-link underline">
                    {s.signInAgain}
                  </a>
                </>
              )}
            </p>
          ),
      )}
    </div>
  );

  if (mode === "import") return <ImportLink s={s} locale={locale} tn={tn} prefix={prefix} full={full} onAdd={addPlan} notes={notes} />;

  // PLAN-01: a signed-in student chooses, per local plan, to import it into the account or discard it.
  const accountImport = !flags.frozen && (
    <AccountImport
      s={s}
      signedIn={!!acct}
      plans={store.plans}
      onImported={async (id) => {
        await loadAccount();
        if (leave()) await load(id);
      }}
      onLink={local.link}
      onRemove={local.drop}
      onDiscard={local.discardBackup}
    />
  );

  // Signed in, the assistant (AGT-06) with the open account plan as its page context.
  const assistant = as && acct && <AssistantLauncher s={as} locale={locale} planId={open?.a.id} onEvent={account.onAssistant} />;
  // Signed in, "Get set up" (PLAN-08).
  const { steps } = setup;
  const empty = !active || !plan || starting;
  // The card goes away (dismissed, or its last step done): focus moves to the plan, not to <body>.
  const toPlan = () => (area.current ?? document.getElementById("start-import"))?.focus();
  const setupCard = steps?.next && (
    <Setup
      s={s}
      prefix={prefix}
      steps={steps}
      next={steps.next}
      empty={empty}
      onReviewed={() => setup.reviewed(toPlan)}
      onDismiss={() => {
        setup.dismiss();
        toPlan();
      }}
    />
  );
  // `assistant` and `accountImport` keep their places in both views: the conversation and the import message survive a switch.
  // What an action just did; outside both views, so a message survives the switch (the last plan deleted).
  const live = (
    <p aria-live="polite" className="sr-only">
      {said}
    </p>
  );
  if (empty) {
    return (
      <>
        {live}
        {assistant}
        {setupCard}
        {accountImport}
        {notes}
        <Start s={s} locale={locale} tn={tn} prefix={prefix} full={full} setup={!!setupCard} programmes={programmes} onCreate={addPlan} onCancel={active ? () => setStarting(false) : undefined} />
      </>
    );
  }

  // PLAN-13: progress in the plan's MSc programme comes with the check (validate_plan `requirements`); a programme with
  // no rules for this intake says so. `req.programme` guards against the previous plan's answer while the next one loads.
  const covered = programmes.some((p) => p.code === plan.programme);
  const requirements = check.result?.requirements ?? null;
  const req = requirements?.programme === plan.programme ? requirements : null;
  const firstTerm = plan.start_term;
  /** "+ Plan" in the requirements: the term is chosen as Explore's "+ Plan" does, the next one the course runs in. */
  function addFromProgramme(code: string, periods: string[]) {
    const term = nextOfferedTerm(periods, new Date(), firstTerm); // the rules count only items from the intake on
    const change = addCourseChange(s, tn, code, term);
    edit(change.edit, change.label);
    say(change.said!);
  }

  return (
    <>
      {live}
      {assistant}
      {setupCard}
      {accountImport}
      <div className="mt-6 outline-none" ref={area} tabIndex={-1}>
        {notes}
        {open && (open.a.by || open.a.pending.length > 0) && (
          <div role="status" className="mb-4 flex flex-col gap-1 rounded-lg border border-border-strong bg-glass px-4 py-3 text-caption font-normal">
            {/* Undo only while the plan is still as the assistant left it: an edit since moves the version on. */}
            {open.undo && open.undo.at === open.a.version && !dirty ? (
              <p className="flex flex-wrap items-center gap-2">
                {s.assistantChanged}
                <button
                  type="button"
                  className={LINK_BTN}
                  onClick={() => {
                    if (!open.undo) return;
                    void account.undoAssistant(open.a.id, open.undo);
                    area.current?.focus(); // the bar goes away: focus stays in the plan
                  }}
                >
                  {s.undoAssistant}
                </button>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => {
                    account.dismissUndo();
                    area.current?.focus();
                  }}
                >
                  {s.dismiss}
                </button>
              </p>
            ) : (
              open.a.by && <p>{open.a.by === "assistant" ? s.byAssistant : s.byAgent}</p>
            )}
            {open.a.pending.length > 0 && (
              <p>
                {plural(s, "pending", open.a.pending.length)}{" "}
                <a href={`${prefix}/approvals${open.a.pending.length === 1 ? `/${open.a.pending[0]}` : ""}`} className="text-link underline">
                  {s.review}
                </a>
              </p>
            )}
          </div>
        )}
        <Toolbar
          s={s}
          active={active}
          plan={plan}
          prefix={prefix}
          claimTitle={claimTitle}
          onDeleteLocal={() => local.deletePlan(active.id)}
          setActive={setActive}
          edit={edit}
          onNew={() => setStarting(true)}
          full={full}
          choices={planChoices(store.plans, acct?.plans ?? [])}
          pick={pick}
          account={open && { saving: dirty, onDelete: account.remove }}
          info={info}
          check={check}
          locale={locale}
          programmes={programmes}
        />
        {covered && !req && check.result && check.state === "idle" && check.key === sharedKey && note(s.prog_uncovered)}
        {req && <ProgressCard key={`${active.id}:${plan.programme}`} s={s} locale={locale} req={req} items={plan.items} onAdd={addFromProgramme} />}
        <Board
          s={s}
          locale={locale}
          plan={plan}
          local={active}
          info={info}
          addInfo={addInfo}
          check={check}
          edit={edit}
          say={say}
          setView={(v) => setActive((p) => ({ ...p, ...v }))}
          tn={tn}
          undo={{ can: canUndo(active), run: () => setActive(undo) }}
        />
      </div>
    </>
  );
}

/** `plan` with the grades `from` has for the same items (an account plan created from `from`, whose grades call failed). */
const withGrades = (plan: Plan, from: Plan): Plan => ({
  ...plan,
  items: plan.items.map((i) => {
    const grade = from.items.find((x) => x.item_id === i.item_id)?.grade;
    return grade != null ? { ...i, grade } : i;
  }),
});

/** First visit and "New plan": from a programme template, blank, or an import (ACC-01: always a new plan). */
function Start({ s, locale, tn, prefix, full, setup, programmes, onCreate, onCancel }: { s: S; locale: "en" | "da"; tn: (t: string) => string; prefix: string; full: boolean; setup: boolean; programmes: Programme[]; onCreate: (p: Plan, label: string) => boolean | Promise<boolean>; onCancel?: () => void }) {
  const options = useMemo(() => startOptions(defaultStart(new Date())), []);
  const [list, setList] = useState<Template[] | "failed" | null>(null);
  const [tpl, setTpl] = useState("");
  const [tplStart, setTplStart] = useState(options.find((t) => t.endsWith("autumn")) ?? options[0]);
  const [blankStart, setBlankStart] = useState(options[0]);
  const [blankProgramme, setBlankProgramme] = useState<string | null>(null); // an MSc programme: its intake replaces the first term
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
      const pasted = pastedPlan(res.items, s.untitled, start);
      if (!pasted) return setMsg(s.importNone);
      setPreview({ plan: pasted.plan, warnings: pasted.noTerm ? [fill(s.pasteNoTerm, { term: tn(start) })] : [], fromLink: false, label: s.importH });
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

  const card = "glass flex min-w-0 flex-col gap-3 rounded-lg border p-5";
  const picked = list && list !== "failed" ? list.find((x) => x.id === tpl) : undefined;
  // The card appears only when there is something to show (templates, or the paused message): never while loading, so the empty case (production until a human approves one) does not move.
  const showCard = list === "failed" || (Array.isArray(list) && list.length > 0);
  return (
    <>
    {!onCancel && <Example s={s} locale={locale} tn={tn} start={tplStart} full={full} onCreate={onCreate} />}
    <section data-tour="plan-start" aria-labelledby="start-h" className="mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 id="start-h" tabIndex={-1} className="text-[1.375rem] font-semibold leading-tight outline-none">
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
                  <p className="text-caption font-normal text-muted-foreground tabular-nums">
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
            onCreate(blankPlan(blankTitle, s.untitled, blankProgramme, blankStart), s.create);
          }}
        >
          <h3 className="font-semibold">{s.blank}</h3>
          <p className="text-caption font-normal text-muted-foreground">{s.blankHint}</p>
          <label className="flex flex-col gap-1">
            <span className="label-mono text-muted-foreground">{s.planTitle}</span>
            <input id="start-blank" className={FIELD} value={blankTitle} maxLength={120} placeholder={s.untitled} onChange={(e) => setBlankTitle(e.target.value)} />
          </label>
          {programmes.length > 0 && (
            <ProgrammeFields
              s={s}
              programmes={programmes}
              programme={blankProgramme}
              start={blankStart}
              onChange={(v) => {
                setBlankProgramme(v.programme);
                setBlankStart(startFor(v, options));
              }}
            />
          )}
          {!blankProgramme && <TermSelect s={s} tn={tn} options={options} value={blankStart} onChange={setBlankStart} />}
          <button type="submit" className={`${BTN} mt-auto h-11 text-body`} disabled={full}>
            {s.blank}
          </button>
        </form>
        <div className={card}>
          <h3 className="font-semibold">{s.importH}</h3>
          <label className="flex flex-col gap-1">
            <span className="text-caption font-normal text-muted-foreground">{s.importHint}</span>
            <span className="text-caption font-normal text-muted-foreground">{s.pastePrivacy}</span>
            <textarea id="start-import" ref={box} rows={4} maxLength={20000} aria-label={s.importLabel} className="mt-1 w-full rounded-md border border-input bg-card px-3 py-2 text-caption text-card-foreground focus-visible:border-ring max-md:text-base" />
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
      {/* "Get set up" already leads to /connect. */}
      {!setup && (
        <p className="flex min-h-11 flex-wrap items-center gap-x-1.5 text-caption font-normal text-muted-foreground">
          {s.assistant}
          <a href={`${prefix}/connect`} className="text-link underline">
            {s.assistantLink}
          </a>
        </p>
      )}
    </section>
    </>
  );
}

/**
 * The empty state's example (I-5): one fixed first year of real DTU courses (lib/example-plan.json, checked clash-free
 * by backend/tests/tools/test_example_plan.py), drawn read-only with the same board and labelled "Example". It needs
 * no API call, so it shows when no template is approved (production today) and when the API is down. "Start from
 * this" adds it as a new plan, moved by whole years to the coming autumn; "Start blank" and "Import" go to those forms.
 */
type ExampleData = typeof EXAMPLE;

type ExampleProps = { s: S; locale: "en" | "da"; tn: (t: string) => string; start: string; full: boolean; onCreate: (p: Plan, label: string) => boolean | Promise<boolean> };

// Bundled with the planner (about 1.2 KB gzip), not fetched on demand: a late example board appeared above "Start a
// plan" and pushed it down the page after first paint (a layout shift, e2e plan.spec "nothing moves").
const Example = (props: ExampleProps) => <ExampleBoard {...props} example={EXAMPLE} />;

function ExampleBoard({ s, locale, tn, start, full, onCreate, example }: ExampleProps & { example: ExampleData }) {
  const year = start.slice(0, 4); // only the year moves it: another term of the same year keeps the same plan
  const plan = useMemo(() => examplePlan(example, s.exampleTitle, year), [s.exampleTitle, year, example]);
  const info = useMemo(() => exampleInfo(example, locale), [locale, example]);
  const local = useMemo(() => newLocal(plan, "example", s.exampleLabel, 0), [plan, s.exampleLabel]);
  const go = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById(id)?.focus();
  };
  const noop = () => {};
  return (
    <section aria-labelledby="example-h" className="mt-8">
      <p className="label-mono text-muted-foreground">{s.exampleLabel}</p>
      <h2 id="example-h" className="mt-2 text-[1.375rem] leading-tight font-semibold">
        {s.exampleTitle}
      </h2>
      <p className="mt-1 max-w-2xl text-muted-foreground">{s.exampleLead}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {/* The empty planner's one primary call to action (T13); seen once, never in the daily planner. */}
        <Magnetic>
          <button type="button" className={BTN_PRIMARY} disabled={full} onClick={() => onCreate(plan, s.exampleTitle)}>
            <span data-magnetic-label>{s.startFromThis}</span>
          </button>
        </Magnetic>
        <a href="#start-blank" className={`${BTN} h-11 text-body`} onClick={go("start-blank")}>
          {s.blank}
        </a>
        <a href="#start-import" className={`${BTN} h-11 text-body`} onClick={go("start-import")}>
          {s.importH}
        </a>
      </div>
      <div className="mt-2 rounded-lg border border-dashed p-4 max-md:px-3">
        <Board s={s} locale={locale} plan={plan} local={local} info={info} addInfo={noop} check={{ result: null, state: "idle" }} edit={noop} say={noop} setView={noop} tn={tn} readOnly />
      </div>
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
  onAdd: () => unknown;
  onCancel?: () => void;
}) {
  const [checked, setChecked] = useState<Checked | "failed" | null>(null);
  const [adding, setAdding] = useState(false); // signed in, it goes to the account first (create_plan, then grades)
  useEffect(() => {
    void checkPlan(stripGrades(plan)).then((r) => setChecked(isFailed(r) ? "failed" : r), () => setChecked("failed"));
  }, [plan]);
  const terms = planTerms(plan);
  const { found, errors, warnings: hints } = previewFindings(checked === "failed" ? null : checked);
  return (
    <section aria-labelledby="preview-h" className="glass mt-8 rounded-lg border p-5">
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
      <p className="mt-1 text-muted-foreground tabular-nums">{fill(s.previewMeta, { courses: plural(s, "courses", plan.items.length), terms: plural(s, "terms", terms.length) })}</p>
      <div className="mt-2 text-caption font-normal" aria-live="polite">
        {checked === null ? (
          s.checking
        ) : checked === "failed" ? (
          s.previewUnchecked
        ) : found.length ? (
          <>
            <p>{fill(s.previewIssues, { problems: plural(s, "problems", errors), warnings: plural(s, "warnings", hints) })}</p>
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
        {full ? (
          <button type="button" className={BTN_PRIMARY} disabled>
            {s.addAsNew}
          </button>
        ) : (
          <ProgressButton
            pending={adding}
            pendingLabel={s.adding}
            doneLabel=""
            className="h-11 px-5 text-body"
            onClick={() => {
              const r = onAdd();
              if (r instanceof Promise) {
                setAdding(true);
                void r.finally(() => setAdding(false));
              }
            }}
          >
            {s.addAsNew}
          </ProgressButton>
        )}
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
function ImportLink({ s, locale, tn, prefix, full, onAdd, notes }: { s: S; locale: "en" | "da"; tn: (t: string) => string; prefix: string; full: boolean; onAdd: (p: Plan, label: string) => boolean | Promise<boolean>; notes: React.ReactNode }) {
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
        onAdd={async () => {
          // Only once it is really saved: on a failure the error above says so and the page stays.
          if (await onAdd(plan, s.importH)) router.push(`${prefix}/plan`);
        }}
      />
      <a href={`${prefix}/plan`} className="mt-4 inline-flex min-h-11 items-center text-caption text-link underline">
        {s.openPlanner}
      </a>
    </>
  );
}
