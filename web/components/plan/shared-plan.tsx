"use client";

import { ArrowLeft, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Checked } from "@/app/(site)/plan/actions";
import { useMedia, WIDE } from "@/components/motion/use-media";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isMain, type Plan } from "@/lib/plan";
import { clashesIn, inSemester } from "@/lib/plan-checks";
import { aboutPlan } from "@/lib/plan-form";
import { hasResults } from "@/lib/plan-import";
import { fill, type Locale, type S, termIn, termName, termShort } from "@/lib/plan-text";
import { degreeTotal, type Info, passedEcts, planTerms, semesterEcts, semesterGroups, summary } from "@/lib/plan-view";
import { itemCategories, type Programme } from "@/lib/programme";
import { aimFocus } from "./focus";
import { PartsWindow } from "./parts-window";
import { PlanHead } from "./plan-head";
import { PlanSemesters, semesterId } from "./plan-semesters";
import { SemesterTabs } from "./semester-tabs";
import { Timetable } from "./timetable";

/**
 * Somebody's plan behind a link (SHR-01), to look at: nothing in it can be changed. What was passed shows only when the
 * link says it; then "This is my own plan" is there too. Clashes are marked, without a way to solve them. The semesters or,
 * as in the student's own plan, one semester's timetable.
 * `focus`: it came from the form, which is gone, so its name takes the focus. `kept`: it is copied, and the planner can't be
 * opened without a connection. `s`: t.plan.windows, `parts`: t.plan.client. `checked`: validate_plan's answer, null while it runs or can't.
 */
export function SharedPlan({ s, parts, locale, plan, info, checked, programmes, focus, busy, kept, onCopy, onOwn }: { s: S; parts: S; locale: Locale; plan: Plan; info: Info; checked: Checked | null; programmes: Programme[]; focus: boolean; busy: boolean; kept: boolean; onCopy: () => void; onOwn: () => void }) {
  const title = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (focus) title.current?.focus();
  }, [focus]);
  const results = hasResults(plan);
  const known = programmes.find((p) => p.code === plan.programme);
  const rules = checked?.requirements && checked.requirements.programme === plan.programme ? checked.requirements : null;
  const total = degreeTotal(plan, rules) ?? (known ? 120 : null);
  const terms = planTerms(plan, info, { total });
  const { ects, total: planned } = summary(plan, { id: "", versions: [], cursor: 0 }, info, checked);
  const groups = semesterGroups(terms);
  const mains = groups.map((g) => g.find(isMain) ?? g[0]);
  const issues = clashesIn(checked?.issues ?? []);
  const category = itemCategories(rules);
  const wide = useMedia(WIDE);
  const [now] = useState(() => new Date());
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState("semesters");
  const [all, setAll] = useState(false);
  const term = picked && mains.includes(picked) ? picked : mains[0];
  const show = (to: string, at = term) => {
    setPicked(at);
    setView(to);
  };
  const semesterTabs = (look: "tab" | "chip") => (
    <SemesterTabs
      semesters={mains.map((t) => ({ term: t, title: termName(t, locale), short: termShort(t, locale), ects: semesterEcts(ects, t), target: plan.ects_target, mark: inSemester(issues, plan, t) ? ("problem" as const) : null }))}
      value={term}
      onChange={setPicked}
      look={look}
      label={parts.semesters}
      panel="shared-plan"
      s={parts}
      locale={locale}
    />
  );
  return (
    <>
      <PlanHead
        shared
        name={
          <span ref={title} tabIndex={-1} className="rounded-xs outline-offset-4">
            {plan.title}
          </span>
        }
        about={aboutPlan(parts, programmes, plan, now, locale)}
        actions={
          <>
            {results && !kept && (
              <Button variant="ghost" disabled={busy} onClick={onOwn} className="max-lg:order-1">
                {s.ownPlan}
              </Button>
            )}
            <Button loading={busy} icon={kept ? undefined : <Copy aria-hidden strokeWidth={1.75} />} onClick={onCopy}>
              {kept ? s.openPlans : s.copyToMine}
            </Button>
          </>
        }
        rules={rules}
        ects={{ planned, passed: passedEcts(plan, info), total, goal: plan.ects_target * mains.length }}
        programme={!!plan.programme}
        results={results}
        onSeeAll={rules ? () => setAll(true) : undefined}
        tabs={
          wide ? (
            <Tabs value={view} onValueChange={(v) => show(v as string)}>
              <TabsList variant="line" aria-label={parts.views}>
                <TabsTrigger value="semesters">{parts.semesters}</TabsTrigger>
                <TabsTrigger value="timetable">{parts.timetable}</TabsTrigger>
              </TabsList>
            </Tabs>
          ) : (
            semesterTabs("tab")
          )
        }
        s={parts}
        locale={locale}
      />
      <div className="mx-auto flex w-full max-w-360 flex-col gap-4 px-(--gutter) pt-5 pb-6 lg:gap-6 lg:pt-6 lg:pb-(--page-end)">
        {view === "timetable" ? (
          <>
            {wide ? (
              semesterTabs("chip")
            ) : (
              <button
                type="button"
                onClick={() => {
                  show("semesters");
                  aimFocus(() => document.getElementById(semesterId(term)));
                }}
                className="-mt-3 -mb-2 -ml-1 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-md pr-2 text-button text-link"
              >
                <ArrowLeft aria-hidden strokeWidth={1.75} className="size-4" />
                {parts.backToPlan}
              </button>
            )}
            <div id="shared-plan" role="tabpanel" tabIndex={-1} aria-label={fill(parts.weekOf, { term: termIn(term, locale) })} className="outline-none">
              <Timetable plan={plan} info={info} group={groups.find((g) => g.includes(term)) ?? groups[0]} ects={ects.get(term) ?? 0} issues={issues} category={category} now={now} s={parts} locale={locale} />
            </div>
          </>
        ) : (
          <div id="shared-plan" {...(wide ? {} : { role: "tabpanel", "aria-label": termName(term, locale) })}>
            <PlanSemesters
              plan={plan}
              info={info}
              issues={issues}
              category={category}
              terms={terms}
              ects={ects}
              term={term}
              onTimetable={(t) => {
                show("timetable", t);
                aimFocus(() => document.getElementById("shared-plan"));
              }}
              now={now}
              s={parts}
              locale={locale}
            />
          </div>
        )}
      </div>
      {rules && <PartsWindow open={all} onClose={() => setAll(false)} rules={rules} s={parts} locale={locale} />}
    </>
  );
}
