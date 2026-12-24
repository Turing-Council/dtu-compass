"use client";

import { Upload } from "lucide-react";
import { type RefObject, useRef } from "react";
import { PAGE_BODY } from "@/components/page-body";
import { PageHead } from "@/components/page-head";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import type { S } from "@/lib/plan-text";

export type ImportProblem = "importUnreadable" | "importEmpty" | "importNoPlan" | "importNotFile" | "importLater";

/** Bringing a plan in: a pasted link, a pasted study plan, or a plan file. `s`: t.plan.windows. Nothing is saved here. */
export function ImportForm({ s, back, text, onText, problem, busy, onShow, onFile, field }: { s: S; back: string; text: string; onText: (text: string) => void; problem: ImportProblem | null; busy: boolean; onShow: () => void; onFile: (file: File) => void; field?: RefObject<HTMLTextAreaElement | null> }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className={`${PAGE_BODY} flex flex-col gap-6 lg:gap-8`}>
      <PageHead title={s.importPlan} text={s.importText} back={{ href: back, text: s.plannerTitle }} className="max-lg:[&_a]:hidden" />
      <form
        className="flex flex-col gap-4 lg:max-w-190 lg:rounded-xl lg:border lg:bg-card lg:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          onShow();
        }}
      >
        <Field ref={field} kind="area" label={s.importLabel} placeholder={s.importPlaceholder} help={s.importHelp} error={problem ? s[problem] : undefined} maxLength={20000} value={text} onChange={(e) => onText(e.target.value)} />
        <div className="flex gap-2.5 max-lg:flex-col">
          <Button type="submit" loading={busy}>
            {busy ? s.importReading : s.importShow}
          </Button>
          <Button variant="secondary" icon={<Upload aria-hidden strokeWidth={1.75} />} onClick={() => file.current?.click()}>
            {s.importFile}
          </Button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            aria-label={s.importFile}
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              e.target.value = ""; // the same file can be chosen again
              if (chosen) onFile(chosen);
            }}
          />
        </div>
      </form>
    </div>
  );
}
