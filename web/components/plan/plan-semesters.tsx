import type { ComponentProps, ReactNode } from "react";
import type { Issue } from "@/app/(site)/plan/actions";
import { type Item, isMain, type Plan } from "@/lib/plan";
import { itemNotes } from "@/lib/plan-notes";
import { capital, ectsText, fill, type Locale, type S, termName } from "@/lib/plan-text";
import { type Info, itemShares, itemTerms, MAX_SEMESTERS, planTerms, semesterEcts, semesterGroups, summary, teachingOver } from "@/lib/plan-view";
import type { CategoryKind } from "@/lib/programme";
import { PlanItem } from "./plan-item";
import { AddRow, SemesterCard, ShortPeriod } from "./semester-card";
import { SemesterWeek } from "./semester-week";

/** What the student's own plan adds to the semesters. Without it a plan can only be looked at. */
export type OwnPlan = {
  /** The button with the dots of a course, and of the thesis */
  menu: (item: Item, term: string) => ReactNode;
  thesisMenu?: ReactNode;
  onAdd: (term: string) => void;
  /** The semester whose row adds the thesis instead of a course */
  thesisTerm?: string | null;
  onAddThesis?: (term: string) => void;
  /** "Add this suggestion" */
  onKeep: (item: Item) => void;
  onAddSemester?: () => void;
  /** Dragging: properties of a course's list item and of a semester */
  itemProps?: (item: Item | "thesis", term: string) => Partial<ComponentProps<typeof PlanItem>>;
  cardProps?: (term: string) => Partial<ComponentProps<typeof SemesterCard>>;
};

/** The id of a semester's title. */
export const semesterId = (term: string) => `semester-${term}`;

/**
 * The semesters of any plan, also of one that is not open: up to four beside each other, more in rows of three, one under
 * the other below 1024 px. On a phone `term` shows only that one semester (the `SemesterTabs` pick it); without it all of
 * them stand under each other. `issues`: the plan's findings. `category`: the part of the degree by item id. `terms`:
 * the terms to show (`planTerms`). `ects`: the sums by term from the check, else our own. `own`: the student can change it.
 */
export function PlanSemesters({
  plan,
  info,
  issues = [],
  category = {},
  terms = planTerms(plan, info),
  ects = summary(plan, { id: "", versions: [], cursor: 0 }, info, null).ects,
  term: shown,
  onTimetable,
  own,
  now = new Date(),
  s,
  locale,
}: {
  plan: Plan;
  info: Info;
  issues?: Issue[];
  category?: Record<string, CategoryKind>;
  terms?: string[];
  ects?: Map<string, number>;
  term?: string;
  onTimetable?: (term: string) => void;
  own?: OwnPlan;
  now?: Date;
  s: S;
  locale: Locale;
}) {
  const groups = semesterGroups(terms);
  const codeParts = new Map(plan.items.map((i) => [i.code, category[i.item_id]]));
  const many = groups.length > 4;

  const course = (item: Item, term: string) => {
    const c = info[item.code];
    const parts = itemTerms(item, info);
    const share = itemShares(item, info).get(term);
    const size = c?.ects == null ? null : parts.length > 1 && share != null ? fill(s.shareOf, { n: ectsText(share, locale), total: ectsText(c.ects, locale) }) : fill(s.ects, { n: ectsText(c.ects, locale) });
    const part = category[item.item_id];
    return (
      <PlanItem
        key={item.item_id}
        code={item.code}
        detail={[size, part && s[`short_${part}`]].filter(Boolean).join(" · ")}
        title={c?.title ?? ""}
        part={part}
        notes={itemNotes(item, term, info, issues, s, locale).slice(0, 2)}
        look={item.suggested ? "suggested" : "plain"}
        keep={item.suggested && own ? { label: s.addSuggestion, onKeep: () => own.onKeep(item) } : undefined}
        menu={own?.menu(item, term)}
        {...own?.itemProps?.(item, term)}
      />
    );
  };
  const inTerm = (term: string) => plan.items.filter((i) => itemTerms(i, info).includes(term));

  return (
    <div className={`grid gap-4 max-lg:gap-8 lg:grid-cols-2 ${many ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}>
      {groups.map((group) => {
        const main = group.find(isMain) ?? group[0];
        const over = teachingOver(main, now);
        const items = inTerm(main);
        const thesis = plan.thesis?.start_term === main ? plan.thesis : null;
        const thesisHere = own?.thesisTerm === main && !!own.onAddThesis;
        const shorts = group.filter((t) => t !== main);
        return (
          <SemesterCard
            key={main}
            title={termName(main, locale)}
            titleId={semesterId(main)}
            ects={semesterEcts(ects, main)}
            target={plan.ects_target}
            s={s}
            locale={locale}
            className={shown && shown !== main ? "max-lg:hidden" : ""}
            week={<SemesterWeek plan={plan} info={info} group={group} partOf={(code) => codeParts.get(code)} s={s} locale={locale} />}
            weekLink={
              onTimetable && (
                <button type="button" onClick={() => onTimetable(main)} className="min-h-11 rounded-xs text-button text-link underline-offset-4 hover:underline">
                  {s.openTimetable}
                </button>
              )
            }
            note={over && s.teachingOver}
            add={
              own &&
              (thesisHere ? (
                <AddRow onClick={() => own.onAddThesis!(main)}>{s.addThesis}</AddRow>
              ) : (
                <AddRow onClick={() => own.onAdd(main)}>
                  {over ? s.addTookCourse : s.addCourse}
                  <span className="sr-only">, {termName(main, locale)}</span>
                </AddRow>
              ))
            }
            shorts={shorts.flatMap((t) => {
              const list = inTerm(t);
              return list.length || own
                ? [
                    <ShortPeriod key={t} title={capital(fill(s.threeWeeks, { month: termName(t, locale).split(" ")[0] }))} onAdd={own && (() => own.onAdd(t))} s={s} data-term={t}>
                      {list.length > 0 && list.map((i) => course(i, t))}
                    </ShortPeriod>,
                  ]
                : [];
            })}
            data-term={main}
            {...own?.cardProps?.(main)}
          >
            {(items.length > 0 || thesis) && (
              <>
                {items.map((i) => course(i, main))}
                {thesis && (
                  <PlanItem
                    code={s.part_thesis}
                    detail={fill(s.ects, { n: ectsText(thesis.ects, locale) })}
                    title={s.thesisTitle}
                    part="thesis"
                    menu={own?.thesisMenu}
                    {...own?.itemProps?.("thesis", main)}
                  />
                )}
              </>
            )}
          </SemesterCard>
        );
      })}
      {own?.onAddSemester && groups.length < MAX_SEMESTERS && (
        <AddRow onClick={own.onAddSemester} className="self-start lg:col-span-1">
          {s.addTerm}
        </AddRow>
      )}
    </div>
  );
}
