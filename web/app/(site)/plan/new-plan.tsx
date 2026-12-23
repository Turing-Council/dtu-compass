"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Magnetic } from "@/components/motion/magnetic";
import { ProgressButton } from "@/components/motion/progress-button";
import { defaultStart, newLocal, type Plan, readImport, stripGrades } from "@/lib/plan";
import { type Checked, checkPlan, type Failed, parsePaste, type Template, templatePlan, templates } from "./actions";
import { Board } from "./board";
import { ProgrammeFields } from "./programme";
import type { Programme } from "@/lib/programme";
import { previewFindings } from "@/lib/plan-checks";
import { blankPlan, blankStart as startFor, exampleInfo, examplePlan, pastedPlan, planTerms, startOptions } from "@/lib/plan-new";
import { fill, issueText, plural, type S } from "@/lib/plan-text";
import { BTN, BTN_PRIMARY, FIELD, SELECT } from "./shared";
import EXAMPLE from "@/lib/example-plan.json";

// The ways to add a whole new plan: the start card and its example, the preview, and /plan/import (ACC-01).

const isFailed = (x: unknown): x is Failed => !!x && typeof x === "object" && "error" in x;

/** First visit and "New plan": from a programme template, blank, or an import (ACC-01: always a new plan). */
export function Start({ s, locale, tn, prefix, full, setup, programmes, onCreate, onCancel }: { s: S; locale: "en" | "da"; tn: (t: string) => string; prefix: string; full: boolean; setup: boolean; programmes: Programme[]; onCreate: (p: Plan, label: string) => boolean | Promise<boolean>; onCancel?: () => void }) {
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
export function ImportLink({ s, locale, tn, prefix, full, onAdd, notes }: { s: S; locale: "en" | "da"; tn: (t: string) => string; prefix: string; full: boolean; onAdd: (p: Plan, label: string) => boolean | Promise<boolean>; notes: React.ReactNode }) {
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
