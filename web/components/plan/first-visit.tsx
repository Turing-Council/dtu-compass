"use client";

import Link from "next/link";
import { useMemo } from "react";
import { PAGE_BODY } from "@/components/page-body";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import EXAMPLE from "@/lib/example-plan.json";
import { defaultStart, isMain, type Plan } from "@/lib/plan";
import { exampleInfo, examplePlan, startOptions } from "@/lib/plan-new";
import { fill, type Locale, type S } from "@/lib/plan-text";
import { PlanSemesters } from "./plan-semesters";
import { usePlannerState } from "./planner-context";
import { usePlanActions } from "./use-plan-actions";

/** The id of its title: gets the focus when the last plan is deleted. */
export const FIRST_TITLE = "planner-title";

/**
 * The planner without a plan (UX-03): make one, bring one, or start from the example, a first year of real courses that
 * can only be looked at. The example is moved to the coming autumn, so what is shown is what "Start from this" adds.
 * `s`: t.plan.windows, `parts`: t.plan.client, the words of the semesters.
 */
export function FirstVisit({ s, parts, locale, importHref, signedIn, onCreate, onStart }: { s: S; parts: S; locale: Locale; importHref: string; signedIn: boolean; onCreate: () => void; onStart: (plan: Plan) => void }) {
  const plan = useMemo(() => {
    const autumn = startOptions(defaultStart(new Date())).find((t) => t.endsWith("autumn"))!;
    return examplePlan(EXAMPLE, s.exampleName, autumn);
  }, [s.exampleName]);
  const info = useMemo(() => exampleInfo(EXAMPLE, locale), [locale]);
  const terms = useMemo(() => [...new Set(plan.items.map((i) => i.start_term))], [plan]);
  return (
    <div className={`${PAGE_BODY} flex flex-col gap-6 lg:gap-10`}>
      <header className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-2">
          <h1 id={FIRST_TITLE} tabIndex={-1} className="w-fit rounded-xs font-heading text-title text-balance outline-offset-4 max-lg:-mb-1.5">
            {s.plannerTitle}
          </h1>
          <p className="max-w-reading text-body text-pretty text-muted-foreground">{s.plannerText}</p>
          <p className="text-detail text-muted-foreground max-lg:order-1 max-lg:text-center lg:pt-1">{signedIn ? s.keptAccount : s.keptHere}</p>
        </div>
        <div className="flex gap-2.5 max-lg:flex-col-reverse lg:shrink-0">
          <Link href={importHref} className={buttonVariants({ variant: "secondary" })}>
            {s.importPlan}
          </Link>
          <Button onClick={onCreate}>{s.createPlan}</Button>
        </div>
      </header>
      <section aria-labelledby="example-title" className="flex flex-col gap-3.5 lg:grid lg:grid-cols-[1fr_auto] lg:items-center lg:gap-4">
        <h2 id="example-title" className="text-card-title lg:text-section">
          {fill(s.example, { name: s.exampleName })}
        </h2>
        {/* Two semesters: each takes half of the row. */}
        <div className="lg:col-span-2 lg:row-start-2 xl:[&>div]:grid-cols-2">
          <PlanSemesters plan={plan} info={info} terms={terms} term={terms.find(isMain)} s={parts} locale={locale} />
        </div>
        <Button variant="secondary" onClick={() => onStart(plan)}>
          {s.startFromThis}
        </Button>
      </section>
    </div>
  );
}

/** The first visit, wired to the planner. */
export function FirstVisitPage() {
  const { s, w, locale, prefix, account, addPlan, full, openWindow } = usePlannerState();
  const { newPlan } = usePlanActions();
  return (
    <FirstVisit
      s={w}
      parts={s}
      locale={locale}
      importHref={`${prefix}/plan/import`}
      signedIn={!!account}
      onCreate={() => newPlan()}
      onStart={(plan) => (full ? openWindow({ kind: "full", then: "create" }) : void addPlan(plan, w.didCreate))}
    />
  );
}
