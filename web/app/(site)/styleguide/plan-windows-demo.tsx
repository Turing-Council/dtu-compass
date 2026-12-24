"use client";

import { type ReactNode, useRef, useState } from "react";
import { AddCourses } from "@/components/plan/add-courses";
import { CalendarPanel } from "@/components/plan/calendar-panel";
import { DeletePlan } from "@/components/plan/delete-plan";
import { FullList } from "@/components/plan/full-list";
import type { WindowProps } from "@/components/plan/panel-window";
import { PlanForm } from "@/components/plan/plan-form";
import { SharePanel } from "@/components/plan/share-panel";
import { VersionHistory } from "@/components/plan/version-history";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import type { VersionRow } from "@/lib/plan-history";
import { fill, type Locale, type S } from "@/lib/plan-text";
import type { Programme } from "@/lib/programme";
import { INFO, PLAN } from "./plan-parts-demo";

const PROGRAMMES: Programme[] = [
  { code: "msc-example", name: "Example Programme", intake_from: "2024-autumn" },
  { code: "msc-other", name: "Another Example with a Longer Name", intake_from: "2024-autumn" },
];
const WINDOWS = ["add", "thesis", "share", "calendar", "new", "edit", "history", "delete", "full"] as const;

/** The planner's windows, each opened by a button, with a made-up plan. Nothing is kept; a search and a link ask the real server. */
export function PlanWindowsDemo({ s, locale }: { s: S; locale: Locale }) {
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const pressed = useRef<HTMLButtonElement>(null);
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const props: WindowProps = { open: open !== null, onOpenChange: (next) => !next && setOpen(null), finalFocus: () => pressed.current ?? true };
  const anchor = () => pressed.current;
  const done = (text: string) => {
    toast({ kind: "done", text });
    setOpen(null);
  };
  const of: Record<string, () => ReactNode> = {
    add: () => <AddCourses {...props} s={s} locale={locale} plan={PLAN} info={INFO} term="2027-autumn" msc online onAdd={() => done(s.add0)} onAddThesis={() => done(s.thesisAdd)} />,
    thesis: () => <AddCourses {...props} s={s} locale={locale} plan={{ ...PLAN, thesis: null }} info={INFO} term="2028-spring" tab="thesis" msc online onAdd={() => done(s.add0)} onAddThesis={() => done(s.thesisAdd)} />,
    share: () => <SharePanel {...props} s={s} plan={PLAN} prefix={locale === "da" ? "/da" : ""} anchor={anchor} />,
    calendar: () => <CalendarPanel {...props} s={s} locale={locale} plan={PLAN} info={INFO} anchor={anchor} />,
    new: () => <PlanForm {...props} s={s} locale={locale} programmes={PROGRAMMES} onCreate={() => (done(s.create), true)} />,
    edit: () => <PlanForm {...props} s={s} locale={locale} programmes={PROGRAMMES} plan={PLAN} account={false} onSave={() => done(s.saved)} />,
    history: () => <VersionHistory {...props} s={s} locale={locale} name={PLAN.title} versions={versions} onGoBack={(_, when) => done(fill(s.wentBack, { when }))} />,
    delete: () => <DeletePlan {...props} s={s} name={PLAN.title} where="browser" onDelete={() => done(fill(s.deleted, { name: PLAN.title }))} />,
    full: () => (
      <FullList
        {...props}
        s={s}
        plans={[1, 2, 3, 4, 5].map((n) => ({ key: String(n), name: `${PLAN.title} ${n}`, detail: fill(s.sumOf120, { n: n * 10 }), open: n === 1 }))}
        max={5}
        where="browser"
        onDelete={() => done(fill(s.deleted, { name: PLAN.title }))}
      />
    ),
  };
  const label: Record<string, string> = { add: s.add0, thesis: s.thesisAdd, share: s.shareTitle, calendar: s.calTitle, new: s.newTitle, edit: s.editTitle, history: s.historyTitle, delete: s.deleteThis, full: fill(s.fullTitle, { n: 5 }) };
  return (
    <div className="flex flex-wrap gap-2" lang={locale}>
      {WINDOWS.map((w) => (
        <Button
          key={w}
          variant="secondary"
          onClick={(e) => {
            pressed.current = e.currentTarget;
            const day = 86_400_000;
            const now = Date.now();
            const row = (id: string, text: string, days: number, by: VersionRow["by"], current = false): VersionRow => ({ id, text, at: now - days * day, by, current });
            setVersions([row("3", fill(s.didRemove, { code: "00005" }), 0, "you", true), row("2", s.didThesis, 0, "assistant"), row("1", s.didEdit, 1, "agent"), row("0", s.didCreate, 40, "you")]);
            setShown(w);
            setOpen(w);
          }}
        >
          {label[w]}
        </Button>
      ))}
      {shown && <div key={shown}>{of[shown]()}</div>}
    </div>
  );
}
