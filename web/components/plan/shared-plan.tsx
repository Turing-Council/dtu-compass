"use client";

import { Copy } from "lucide-react";
import { useState } from "react";
import type { Checked } from "@/app/(site)/plan/actions";
import { Button } from "@/components/ui/button";
import type { Plan } from "@/lib/plan";
import { clashesIn, semesterProblems } from "@/lib/plan-checks";
import { programmeName } from "@/lib/plan-form";
import { hasResults } from "@/lib/plan-import";
import { fill, type Locale, programmeText, type S, termIn, termName, termShort } from "@/lib/plan-text";
import { degreeTotal, type Info, itemShares, planTerms, semesterEcts, semesterGroups, summary } from "@/lib/plan-view";
import { itemCategories, type Programme } from "@/lib/programme";
import { PlanHead } from "./plan-head";
import { PlanSemesters } from "./plan-semesters";
import { SemesterTabs } from "./semester-tabs";

/**
 * Somebody's plan behind a link (SHR-01), to look at: nothing in it can be changed. What was passed shows only when the
 * link says it; then "This is my own plan" is there too. Clashes are marked, without a way to solve them.
 * `s`: t.plan.windows, `parts`: t.plan.client. `checked`: validate_plan's answer, null while it runs or can't.
 */
export function SharedPlan({ s, parts, locale, plan, info, checked, programmes, busy, onCopy, onOwn }: { s: S; parts: S; locale: Locale; plan: Plan; info: Info; checked: Checked | null; programmes: Programme[]; busy: boolean; onCopy: () => void; onOwn: () => void }) {
  const results = hasResults(plan);
  const known = programmes.find((p) => p.code === plan.programme);
  const rules = checked?.requirements && checked.requirements.programme === plan.programme ? checked.requirements : null;
  const total = degreeTotal(plan, rules) ?? (known ? 120 : null);
  const terms = planTerms(plan, info, { total });
  const { ects, total: planned } = summary(plan, { id: "", versions: [], cursor: 0 }, info, checked);
  const mains = semesterGroups(terms).map((g) => g.find((t) => /autumn|spring/.test(t)) ?? g[0]);
  const passed = plan.items.filter((i) => i.status === "passed").reduce((sum, i) => sum + [...itemShares(i, info).values()].reduce((a, b) => a + b, 0), 0);
  const issues = clashesIn(checked?.issues ?? []);
  const [picked, setPicked] = useState<string | null>(null);
  const term = picked && mains.includes(picked) ? picked : mains[0];
  const programme = known ? programmeName(s, known) : plan.programme && programmeText(plan.programme);
  return (
    <>
      <PlanHead
        shared
        name={plan.title}
        about={[programme, fill(parts.startedIn, { term: termIn(plan.start_term, locale) })].filter(Boolean).join(", ")}
        actions={
          <>
            {results && (
              <Button variant="ghost" disabled={busy} onClick={onOwn} className="max-lg:order-1">
                {s.ownPlan}
              </Button>
            )}
            <Button loading={busy} icon={<Copy aria-hidden strokeWidth={1.75} />} onClick={onCopy}>
              {s.copyToMine}
            </Button>
          </>
        }
        rules={rules}
        ects={{ planned, passed, total, goal: plan.ects_target * mains.length }}
        programme={!!plan.programme}
        results={results}
        tabs={
          <div className="lg:hidden">
            <SemesterTabs
              semesters={mains.map((t) => ({ term: t, title: termName(t, locale), short: termShort(t, locale), ects: semesterEcts(ects, t), target: plan.ects_target, mark: semesterProblems(issues, plan, t) ? ("problem" as const) : null }))}
              value={term}
              onChange={setPicked}
              label={parts.semesters}
              panel="shared-semesters"
              s={parts}
              locale={locale}
            />
          </div>
        }
        s={parts}
        locale={locale}
      />
      <div id="shared-semesters" className="mx-auto w-full max-w-360 px-(--gutter) pt-5 pb-6 lg:pt-6 lg:pb-(--page-end)">
        <PlanSemesters plan={plan} info={info} issues={issues} category={itemCategories(rules)} terms={terms} ects={ects} term={term} s={parts} locale={locale} />
      </div>
    </>
  );
}
