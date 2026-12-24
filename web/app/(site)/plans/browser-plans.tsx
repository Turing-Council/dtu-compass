"use client";

import { ChevronRight } from "lucide-react";
import { SettingsRow } from "@/components/settings-row";
import { SignedOut } from "@/components/signed-out";
import { Button } from "@/components/ui/button";
import { TextLink } from "@/components/ui/text-link";
import { useCourseInfo } from "@/components/plan/use-course-info";
import { useLocalPlans } from "@/components/plan/use-local-plans";
import { useOnline } from "@/components/plan/use-connected";
import { fill } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import { openHash } from "@/lib/my-plans";
import { current, type LocalPlan, type Plan } from "@/lib/plan";
import type { S } from "@/lib/plan-text";
import { localSumText } from "@/lib/plan-words";
import type { Programme } from "@/lib/programme";

type Props = {
  plans: LocalPlan[];
  /** Missing while the account can't take a plan: they open from here instead. `full`: why it can't take one more. */
  save?: { onSave: (p: LocalPlan) => void; busy: string | null; failed: { id: string; signedOut: boolean } | null; full: string | null };
  s: Dict["plans"]["client"];
  w: S;
  locale: "en" | "da";
  programmes: Programme[];
};

/** The plans that are only in this browser (PLAN-01). Nothing moves by itself when you sign in: each one waits for its own press. */
export function BrowserPlans({ plans, save, s, w, locale, programmes }: Props) {
  // One plan with the courses of all: their ECTS are asked for once.
  const all: Plan | null = plans.length ? { ...current(plans[0]), items: plans.flatMap((p) => current(p).items) } : null;
  const { info } = useCourseInfo(all, useOnline(), locale);
  if (!plans.length) return null;
  const many = plans.length > 1;
  return (
    <section aria-labelledby="browser-h" className="flex flex-col gap-2">
      <div className="flex flex-col gap-2.5">
        <h2 id="browser-h" className="text-section">
          {s.browser}
        </h2>
        <p className="text-body text-pretty">{save ? (many ? s.browserSaveN : s.browserSave) : many ? s.browserOpenN : s.browserOpen}</p>
      </div>
      <ul>
        {plans.map((p) => {
          const name = current(p).title || s.untitled;
          return (
            <li key={p.id}>
              <SettingsRow inline={!save} title={<span className="[overflow-wrap:anywhere]">{name}</span>} text={localSumText(w, p, info, programmes, locale)}>
                {save ? (
                  <div className="flex flex-col gap-1.5 lg:shrink-0 lg:items-end">
                    <Button
                      variant="secondary"
                      loading={save.busy === p.id}
                      disabled={!!save.full && !p.account_id}
                      focusableWhenDisabled
                      aria-describedby={save.full ? "plans-full" : undefined}
                      onClick={() => save.onSave(p)}
                      className="data-disabled:cursor-not-allowed data-disabled:opacity-45 data-disabled:hover:bg-field"
                    >
                      {save.busy === p.id ? s.saving : s.save}
                      <span className="sr-only"> {name}</span>
                    </Button>
                  </div>
                ) : (
                  <TextLink href={`${locale === "da" ? "/da" : ""}/plan${openHash(p.id)}`} endIcon={<ChevronRight aria-hidden strokeWidth={1.75} className="size-4!" />} className="min-h-6 shrink-0">
                    {s.open}
                    <span className="sr-only"> {name}</span>
                  </TextLink>
                )}
              </SettingsRow>
              {save?.failed?.id === p.id && (
                <p role="alert" className="pt-2 text-detail text-bad-text">
                  {save.failed.signedOut ? <SignedOut s={s} /> : fill(s.saveFailed, { name })}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {save?.full && <p className="text-detail text-muted-foreground">{save.full}</p>}
    </section>
  );
}

/** The same while the account can't be reached. */
export const StillHere = (props: Omit<Props, "plans" | "save">) => <BrowserPlans {...props} plans={useLocalPlans().store?.plans ?? []} />;
