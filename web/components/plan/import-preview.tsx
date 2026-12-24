"use client";

import { useEffect, useRef } from "react";
import { PAGE_BODY } from "@/components/page-body";
import { PageHead } from "@/components/page-head";
import { Signal, type SignalKind } from "@/components/signal";
import { Button } from "@/components/ui/button";
import type { Plan } from "@/lib/plan";
import { previewLines } from "@/lib/plan-import";
import { ectsText, fill, type Locale, plural, type S } from "@/lib/plan-text";
import type { Info } from "@/lib/plan-view";
import { planEcts } from "@/lib/plan-words";

export type PreviewRow = { kind: SignalKind; title: string; text?: string };

/**
 * "Is this your plan?" (ACC-01): what was read, before anything is saved. `rows`: what to look at, the worst first; `note`:
 * the check still runs or can't. `s`: t.plan.windows. The title takes the focus, because the form is gone.
 */
export function ImportPreview({ s, locale, back, plan, info, rows, note, adding, failed, onAdd, onCancel }: { s: S; locale: Locale; back: string; plan: Plan; info: Info; rows: PreviewRow[]; note: string | null; adding: boolean; failed: boolean; onAdd: () => void; onCancel: () => void }) {
  const title = useRef<HTMLSpanElement>(null);
  useEffect(() => title.current?.focus(), []);
  const ects = planEcts(plan, info);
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
            <li key={n} className={`flex items-center gap-3.5 border-t px-4 py-3.5 lg:px-5 ${r.kind === "problem" ? "bg-bad-surface" : ""}`}>
              <Signal kind={r.kind} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 [overflow-wrap:anywhere]">
                <p className="text-body font-semibold">{r.title}</p>
                {r.text && <p className="text-detail text-muted-foreground">{r.text}</p>}
              </div>
            </li>
          ))}
        </ul>
        <p role="status" className="border-t px-4 py-3.5 text-detail text-muted-foreground empty:hidden lg:px-6">
          {note}
        </p>
      </section>
      <div className="flex flex-col gap-3">
        <div className="flex gap-2.5 max-lg:flex-col">
          <Button loading={adding} onClick={onAdd}>
            {adding ? s.adding : s.addAsNew}
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            {s.cancel}
          </Button>
        </div>
        <p role="alert" className="text-detail text-bad-text empty:hidden">
          {failed ? s.notAdded : ""}
        </p>
      </div>
    </div>
  );
}
