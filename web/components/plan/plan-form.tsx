"use client";

import { useRef, useState } from "react";
import { SignedOut } from "@/components/signed-out";
import { Button } from "@/components/ui/button";
import { Window, WindowFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { SelectList } from "@/components/ui/select-list";
import type { Kept, Plan } from "@/lib/plan";
import { type Change, targetOptions } from "@/lib/plan-changes";
import { editChange, firstValues, formPlan, type FormValues, lengthOf, OTHER, programmeName, proposedName, startFor, startTerms, valuesOf } from "@/lib/plan-form";
import { MAX_SEMESTERS } from "@/lib/plan-view";
import { ectsText, fill, type Locale, plural, type S, termName } from "@/lib/plan-text";
import type { Programme } from "@/lib/programme";
import type { WindowProps } from "./panel-window";

export type PlanFormProps = WindowProps & {
  /** t.plan.windows */
  s: S;
  locale: Locale;
  /** The programmes we have rules for (get_dataset_info). */
  programmes: Programme[];
} & (
    | {
        /** Without a plan: "New plan". `until`: the last term to show. Not true: it could not be kept, and the form stays. */
        plan?: undefined;
        onCreate: (plan: Plan, until: string) => boolean | Promise<Kept>;
      }
    | {
        /** The plan to edit. */
        plan: Plan;
        /** A plan in an account counts in whole ECTS. */
        account: boolean;
        /** Null: nothing was changed. */
        onSave: (change: Change | null) => void;
      }
  );

/** "New plan" and "Edit plan" (ACC-01, PLAN-01, PLAN-13): three short questions. Nothing is saved before the button is pressed. */
export function PlanForm(props: PlanFormProps) {
  const { s, open, onOpenChange, finalFocus } = props;
  const first = useRef<HTMLDivElement>(null);
  const toFirst = () => first.current?.querySelector<HTMLElement>("button") ?? true;
  const [busy, setBusy] = useState(false);
  const id = "plan-form";
  return (
    <Window
      open={open}
      onOpenChange={onOpenChange}
      finalFocus={finalFocus}
      initialFocus={toFirst}
      title={props.plan ? s.editTitle : s.newTitle}
      text={props.plan ? undefined : s.newText}
      closeLabel={s.close}
      contentClassName="gap-5"
      footer={
        <WindowFooter cancel={s.cancel}>
          <Button type="submit" form={id} loading={busy}>
            {props.plan ? s.save : busy ? s.creating : s.create}
          </Button>
        </WindowFooter>
      }
    >
      <div ref={first} className="contents">
        <Questions id={id} {...props} onBusy={setBusy} toFirst={toFirst} />
      </div>
    </Window>
  );
}

function Questions({ id, onBusy, toFirst, ...props }: PlanFormProps & { id: string; onBusy: (busy: boolean) => void; toFirst: () => HTMLElement | true }) {
  const { s, locale, programmes, plan } = props;
  const [now] = useState(() => new Date());
  const [v, setV] = useState<FormValues>(() => (plan ? valuesOf(plan, programmes) : firstValues(now)));
  const [error, setError] = useState<"study" | "keep" | "signedOut" | null>(null);
  const set = (next: Partial<FormValues>) => setV((old) => ({ ...old, ...next }));
  const terms = startTerms(programmes, v.programme, now, plan?.start_term);
  const length = lengthOf(v);

  async function submit() {
    if (!v.programme) {
      setError("study");
      const field = toFirst();
      if (field !== true) field.focus();
      return;
    }
    setError(null);
    if (props.plan) return props.onSave(editChange(s, programmes, props.plan, v));
    const made = formPlan(s, programmes, v);
    onBusy(true);
    const kept = await props.onCreate(made.plan, made.until);
    onBusy(false);
    if (kept !== true) setError(kept || "keep");
  }

  return (
    <form
      id={id}
      noValidate
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <SelectList
        label={s.study}
        placeholder={s.studyPlaceholder}
        searchLabel={s.studySearch}
        nothingFound={s.studyNone}
        closeLabel={s.close}
        error={error === "study" ? s.studyMissing : undefined}
        options={[...programmes.map((p) => ({ value: p.code, label: programmeName(s, p) })), { value: OTHER, label: s.studyOther, detail: s.studyOtherText, always: true }]}
        value={v.programme}
        onValueChange={(programme) => {
          setError(null);
          set({ programme, start: startFor(startTerms(programmes, programme, now, plan?.start_term), v.start, now) });
        }}
      />
      <SelectField label={s.started} placeholder={s.startedPlaceholder} closeLabel={s.close} options={terms.map((t) => ({ value: t, label: termName(t, locale) }))} value={v.start} onValueChange={(start) => set({ start })} />
      {!plan && v.programme === OTHER && (
        <SelectField
          label={s.howMany}
          placeholder={s.howMany}
          closeLabel={s.close}
          options={Array.from({ length: MAX_SEMESTERS }, (_, n) => ({ value: String(n + 1), label: plural(s, "semesters", n + 1) }))}
          value={String(v.semesters)}
          onValueChange={(n) => set({ semesters: Number(n) })}
        />
      )}
      <Field label={s.planName} maxLength={120} autoComplete="off" value={v.title ?? proposedName(s, programmes, v.programme)} onChange={(e) => set({ title: e.target.value })} />
      {props.plan && (
        <SelectField
          label={s.target}
          placeholder={s.target}
          closeLabel={s.close}
          options={targetOptions(v.target, props.account).map((n) => ({ value: String(n), label: n === 30 ? s.targetNormal : fill(s.sum, { n: ectsText(n, locale) }) }))}
          value={String(v.target)}
          onValueChange={(n) => set({ target: Number(n) })}
        />
      )}
      {length && (!plan || length.msc) && <Length s={s} locale={locale} {...length} />}
      <p role="alert" className="text-detail text-bad-text empty:hidden">
        {error === "keep" ? s.notAdded : error === "signedOut" ? <SignedOut s={{ signedOutNow: s.signedOutNow, signInAgain: s.signInAgain }} /> : ""}
      </p>
    </form>
  );
}

/** How long the plan will be: a bar per semester. */
function Length({ s, locale, terms, ects, msc }: { s: S; locale: Locale; terms: string[]; ects: number; msc: boolean }) {
  const title = msc ? fill(s.twoYears, { ects }) : fill(s.lengthEcts, { length: s.lengths.split("|")[terms.length - 1], ects });
  return (
    <div className="flex flex-col gap-2.5 rounded-md bg-muted p-4">
      <p className="text-detail font-semibold">{title}</p>
      <ul className="flex gap-1">
        {terms.map((t) => (
          <li key={t} className="flex min-w-0 flex-1 flex-col gap-1.5 text-tiny text-muted-foreground before:h-1.5 before:rounded-xs before:bg-border-strong">
            <span aria-hidden>{fill(t.endsWith("autumn") ? s.autShort : s.sprShort, { yy: t.slice(2, 4) })}</span>
            <span className="sr-only">{termName(t, locale)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
