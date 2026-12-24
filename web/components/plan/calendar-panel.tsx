"use client";

import { Download, Info as InfoIcon } from "lucide-react";
import { useState } from "react";
import { calendarFile } from "@/app/(site)/plan/add-actions";
import { type Failed } from "@/app/(site)/plan/actions";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import type { Plan } from "@/lib/plan";
import { calendarFileName, calendarPlan, calendarStart, calendarTerms, onlyShort } from "@/lib/plan-calendar";
import { fill, type Locale, planFileName, type S, termIn, termName } from "@/lib/plan-text";
import type { Info } from "@/lib/plan-view";
import { listText } from "@/lib/plan-words";
import { isFailed } from "./api";
import { PanelWindow, type WindowProps } from "./panel-window";
import { saveFile } from "./use-share";

export type CalendarPanelProps = WindowProps & {
  /** t.plan.windows */
  s: S;
  locale: Locale;
  plan: Plan;
  /** Facts of the plan's courses, by code. */
  info: Info;
  /** The semester to start on; else the next one with teaching. */
  term?: string;
  anchor?: () => Element | null;
};

/** "Add to your calendar" (PLAN-08): one semester's weekly teaching as a file. Only that semester is sent, without grades. */
export function CalendarPanel({ open, onOpenChange, finalFocus, anchor, ...rest }: CalendarPanelProps) {
  return (
    <PanelWindow open={open} onOpenChange={onOpenChange} finalFocus={finalFocus} anchor={anchor} title={rest.s.calTitle} closeLabel={rest.s.close}>
      <Calendar {...rest} onDone={() => onOpenChange(false)} />
    </PanelWindow>
  );
}

function Calendar({ s, locale, plan, info, term: wanted, onDone }: Pick<CalendarPanelProps, "s" | "locale" | "plan" | "info" | "term"> & { onDone: () => void }) {
  const terms = calendarTerms(plan, info, new Date());
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const term = chosen && terms.includes(chosen) ? chosen : wanted && terms.includes(wanted) ? wanted : calendarStart(plan, info, terms);
  const send = calendarPlan(plan, info, term);
  const empty = send.items.length === 0;

  async function download() {
    setBusy(true);
    const res = await calendarFile(send).catch((): Failed => ({ error: "unavailable" }));
    setBusy(false);
    if (isFailed(res)) return toast({ kind: "problem", text: s.calFailed });
    if (!res.events) return toast({ kind: "problem", text: res.noDates ? s.calNoDates : s.calNoTimes });
    const { untimed } = res;
    const missing = untimed.length && fill(untimed.length === 1 ? s.calMissing1 : s.calMissingN, { codes: listText(untimed, locale) });
    saveFile(res.ics, "text/calendar", calendarFileName(planFileName(plan.title), term));
    toast({ kind: "done", text: missing ? `${s.calDone} ${missing}` : s.calDone });
    onDone();
  }

  return (
    <>
      <SelectField label={s.calSemester} placeholder={s.calPlaceholder} closeLabel={s.close} options={terms.map((t) => ({ value: t, label: termName(t, locale) }))} value={term} onValueChange={setChosen} />
      {empty ? (
        <p role="status" className="flex items-start gap-2 text-detail">
          <InfoIcon aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-muted-foreground" />
          {fill(onlyShort(plan, info, term) ? s.calShortOnly : s.calEmpty, { term: termIn(term, locale) })}
        </p>
      ) : (
        <p className="text-detail text-muted-foreground">{s.calNote}</p>
      )}
      <div className="border-t" />
      <Button className="w-full" disabled={empty} loading={busy} icon={<Download aria-hidden strokeWidth={1.75} />} onClick={() => void download()}>
        {busy ? s.calMaking : s.calDownload}
      </Button>
    </>
  );
}
