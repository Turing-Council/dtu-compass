import { ChevronDown } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { ProgrammeRing } from "@/components/programme-ring";
import { Badge } from "@/components/ui/badge";
import type { Requirements } from "@/lib/programme";
import { DegreeParts } from "./degree-parts";

/** The name of the student's own plan as the button that opens their plans: the trigger of `PlansMenu`. */
export function PlanName({ children, ...props }: ComponentProps<"button">) {
  return (
    <button type="button" {...props} className="-mx-1 inline-flex max-w-[calc(100%+0.5rem)] items-center gap-1.5 rounded-md px-1 text-left hover:bg-muted">
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
      <ChevronDown aria-hidden strokeWidth={1.75} className="size-6 shrink-0" />
    </button>
  );
}

/**
 * The head of a plan: its name, the degree as a ring with its parts, and the row that switches what is under it.
 *
 * - The student's own plan: `name` is `<PlansMenu trigger={<PlanName>…</PlanName>} />`, `status` a `SaveStatus`, and `actions`
 *   stand on a computer only (on a phone they are in the plans menu).
 * - `shared`: `name` is the text, "View only" stands beside it, and `actions` ("Copy to my plans") are there on a phone too.
 *   `results={false}` when the link does not say what is passed.
 * - `rules` null: a plan without degree rules. The ring is grey and a line says why. Undefined: not known yet; the ring is grey.
 *
 * `about` is the programme and the start, `aboutAction` "Edit plan". `ects` holds the sums of the plan. `tabs` is the last row.
 */
export function PlanHead({
  name,
  shared,
  status,
  about,
  aboutAction,
  actions,
  rules,
  ects,
  programme,
  results = true,
  loading,
  onSeeAll,
  tabs,
  s,
  locale,
}: {
  name: ReactNode;
  shared?: boolean;
  status?: ReactNode;
  about?: ReactNode;
  aboutAction?: ReactNode;
  actions?: ReactNode;
  rules: Requirements | null | undefined;
  /** `total`: of the degree, null when the plan does not say which one; the ring then fills against `goal`. */
  ects: { planned: number; passed: number; total: number | null; goal?: number };
  /** Whether the plan names a programme (only matters without rules). */
  programme?: boolean;
  results?: boolean;
  /** The facts of the courses are on their way: the sums would be wrong, so only their place is held. */
  loading?: boolean;
  onSeeAll?: () => void;
  tabs?: ReactNode;
  s: Record<string, string>;
  locale: string;
}) {
  return (
    <section className="border-b bg-card">
      <div className="mx-auto flex w-full max-w-360 flex-col gap-2.5 px-(--gutter) pt-4 lg:gap-0 lg:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center justify-between gap-3 lg:justify-start">
              <h1 className="min-w-0 text-title [overflow-wrap:anywhere]">{name}</h1>
              {shared ? <Badge>{s.viewOnly}</Badge> : status}
            </div>
            {(about || aboutAction) && (
              <p className={`flex-wrap gap-x-2 text-body text-muted-foreground ${shared ? "flex" : "hidden lg:flex"}`}>
                {about}
                {aboutAction}
              </p>
            )}
          </div>
          {actions && <div className="hidden shrink-0 items-center gap-2.5 lg:flex">{actions}</div>}
        </div>
        <div className={`flex items-center gap-4 lg:gap-8 lg:pt-4 ${loading ? "invisible" : ""}`}>
          <ProgrammeRing rules={rules ?? null} planned={ects.planned} passed={ects.passed} total={ects.total} goal={ects.goal} status={results} s={s} locale={locale} />
          <DegreeParts rules={rules} programme={programme} status={results} onSeeAll={onSeeAll} s={s} locale={locale} />
        </div>
        {shared && actions && <div className="flex flex-col gap-2 pt-1 lg:hidden [&>*]:w-full">{actions}</div>}
        {tabs ? <div className="lg:pt-2">{tabs}</div> : <div className="h-2 lg:h-6" />}
      </div>
    </section>
  );
}
