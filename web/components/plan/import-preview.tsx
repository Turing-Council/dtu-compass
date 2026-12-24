"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { PAGE_BODY } from "@/components/page-body";
import { PageHead } from "@/components/page-head";
import type { SignalKind } from "@/components/signal";
import { Button } from "@/components/ui/button";
import type { Plan } from "@/lib/plan";
import { previewLines, resultsText } from "@/lib/plan-import";
import { ectsText, fill, type Locale, plural, type S } from "@/lib/plan-text";
import type { Info } from "@/lib/plan-view";
import { planEcts } from "@/lib/plan-words";
import { CheckRow } from "./check-row";

export type PreviewRow = { kind: SignalKind; title: string; text?: string };

/**
 * "Is this your plan?" (ACC-01): what was read, before anything is saved. `rows`: what to look at, the worst first; `failed`: why it could not be added; `note`:
 * the check still runs or can't; `kept`: it is added, and the planner can't be opened without a connection. `s`: t.plan.windows. The title takes the focus, because the form is gone.
 */
export function ImportPreview({ s, locale, back, plan, info, rows, note, adding, kept, failed, onAdd, onCancel }: { s: S; locale: Locale; back: string; plan: Plan; info: Info; rows: PreviewRow[]; note: string | null; adding: boolean; kept: boolean; failed: ReactNode; onAdd: () => void; onCancel: () => void }) {
  const title = useRef<HTMLSpanElement>(null);
  useEffect(() => title.current?.focus(), []);
  const ects = planEcts(plan, info);
  const results = resultsText(s, plan);
  const courses = plural(s, "found", plan.items.length);
  return (
    <div className={`${PAGE_BODY} flex flex-col gap-6 lg:gap-8`}>
      <PageHead
        title={
          <span ref={title} tabIndex={-1} className="rounded-xs outline-offset-4">
            {s.previewTitle}
          </span>
        }
        text={s.previewText}
        back={{ href: back, text: s.plannerTitle }}
        className="max-lg:[&_a]:hidden"
      />
      <section aria-labelledby="preview-name" className="overflow-hidden rounded-xl border bg-card lg:max-w-190">
        <div className="flex flex-col gap-4 p-4 lg:p-6">
          <div className="flex flex-col gap-0.5">
            <h2 id="preview-name" className="text-section [overflow-wrap:anywhere]">
              {plan.title}
            </h2>
            <p className="text-body text-muted-foreground tabular-nums">{ects === null ? courses : fill(s.previewSum, { n: courses, ects: ectsText(ects, locale) })}</p>
            {results && <p className="text-body text-muted-foreground tabular-nums">{results}</p>}
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 text-body">
            {previewLines(s, plan, locale).map((l) => (
              <div key={l.term} className="contents">
                <dt className="text-muted-foreground">{l.name}</dt>
                <dd className="font-medium tabular-nums">{l.text}</dd>
              </div>
            ))}
          </dl>
        </div>
        <ul>
          {rows.map((r, n) => (
            <CheckRow key={n} {...r} />
          ))}
        </ul>
        <p role="status" className="border-t px-4 py-3.5 text-detail text-muted-foreground empty:hidden lg:px-6">
          {note}
        </p>
      </section>
      <div className="flex flex-col gap-3">
        <div className="flex gap-2.5 max-lg:flex-col">
          <Button loading={adding} onClick={onAdd}>
            {adding ? s.adding : kept ? s.openPlans : s.addAsNew}
          </Button>
          {!kept && (
            <Button variant="ghost" onClick={onCancel}>
              {s.cancel}
            </Button>
          )}
        </div>
        <p role="alert" className="text-detail text-bad-text empty:hidden">
          {failed}
        </p>
      </div>
    </div>
  );
}
