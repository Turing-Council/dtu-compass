import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import type { Issue } from "@/app/(site)/plan/actions";
import { Signal } from "@/components/signal";
import { HALVES } from "@/lib/format";
import { isMain, type Item, type Plan } from "@/lib/plan";
import { capital, dayNames, ectsText, fill, type Locale, plural, type S, termIn, termName } from "@/lib/plan-text";
import { type Info, itemTerms, teachingOver } from "@/lib/plan-view";
import { weekGrid } from "@/lib/plan-week";
import { listText } from "@/lib/plan-words";
import type { CategoryKind } from "@/lib/programme";
import { CourseItem } from "./course-item";
import type { Part } from "./part-colours";
import { IN_TEXT, PartMark } from "./part-mark";
import { AddRow, ShortPeriod } from "./semester-card";

const hours = (half: number) => (half === 2 ? "18–22" : HALVES[half]);

/** One course at one time of the week. `clash`: another one stands there too. */
function Block({ code, title, part, clash, s }: { code: string; title: string; part?: Part; clash: boolean; s: S }) {
  return (
    <div className={`min-h-12 shrink-0 grow rounded-md border px-2 py-2 text-detail xl:px-2.5 ${clash ? "border-bad bg-bad-surface" : "bg-card"}`}>
      <p className="flex items-center justify-between gap-1.5 font-semibold tabular-nums">
        <span>
          <PartMark part={part} className={IN_TEXT} />
          {code}
        </span>
        {clash && <Signal kind="problem" size="sm" label={s.problemMark} />}
      </p>
      <p className="line-clamp-3 hyphens-auto break-words">{title}</p>
    </div>
  );
}

/**
 * The week of one semester with everything in it by name (PLAN-04): a real table on a computer, on a phone the days that
 * hold something, under each other. `group`: the terms of the semester. `side`: what stands beside it before the summary
 * (the clashes, with their fixes). `own`: the student can change it; a free time then offers "Add course".
 */
export function Timetable({
  plan,
  info,
  group,
  ects,
  issues = [],
  category = {},
  side,
  own,
  now = new Date(),
  s,
  locale,
}: {
  plan: Plan;
  info: Info;
  group: string[];
  /** ECTS of the semester's thirteen weeks */
  ects: number;
  issues?: Issue[];
  category?: Record<string, CategoryKind | null>;
  side?: ReactNode;
  own?: { onAdd: (term: string) => void; menu: (item: Item, term: string) => ReactNode };
  now?: Date;
  s: S;
  locale: Locale;
}) {
  const week = weekGrid(plan, info, group);
  const { main, cells, maybe, halves, unknown } = week;
  const days = dayNames(locale, true);
  const parts = new Map(plan.items.map((i) => [i.code, category[i.item_id]]));
  const over = teachingOver(main, now);
  const inTerm = (term: string) => plan.items.filter((i) => itemTerms(i, info).includes(term));
  const count = new Set(inTerm(main).filter((i) => i.status !== "failed").map((i) => i.code)).size;
  const clash = [...cells.values()].some((codes) => codes.length > 1);

  const place = (day: number, half: number) => {
    const key = `${day}-${half}`;
    const codes = cells.get(key) ?? [];
    const other = (maybe.get(key) ?? []).filter((c) => !codes.includes(c));
    return { codes, other };
  };
  const blocks = (codes: string[], other: string[]) => (
    <>
      {codes.map((code) => (
        <Block key={code} code={code} title={info[code]?.title ?? ""} part={parts.get(code)} clash={codes.length > 1} s={s} />
      ))}
      {other.length > 0 && <p className="px-2.5 text-small text-muted-foreground">{fill(s.orCourse, { code: other.join(", ") })}</p>}
    </>
  );
  const add = (day: number, half: number) => `${over ? s.addTookCourse : s.addCourse}, ${days[day]} ${hours(half)}`;

  const foot = [
    s[main.endsWith("spring") ? "weeks_spring" : "weeks_autumn"],
    over ? s.teachingOverText : week.short.filter((x) => !x.codes.length).map((x) => fill(s.nothingShort, { term: termIn(x.term, locale) })).join(" "),
    unknown.length > 0 && fill(s.noTimeCodes, { codes: listText(unknown, locale) }),
  ]
    .filter(Boolean)
    .join(" ");

  const used = days.map((_, day) => day).filter((day) => halves.some((half) => place(day, half).codes.length || place(day, half).other.length));
  const shorts = group.filter((t) => !isMain(t) && inTerm(t).length > 0);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22.5rem] xl:gap-6">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="rounded-xl border bg-card p-4 lg:px-4 lg:py-3.5 xl:px-5">
          <table className="-mx-1.5 hidden w-[calc(100%+0.75rem)] table-fixed border-separate border-spacing-1.5 lg:table">
            <caption className="sr-only">{fill(s.weekOf, { term: termIn(main, locale) })}</caption>
            <thead>
              <tr>
                <td className="w-12" />
                {days.map((d) => (
                  <th key={d} scope="col" className="pt-1 text-left text-detail font-semibold">
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {halves.map((half) => (
                <tr key={half}>
                  <th scope="row" className="pt-2 text-left align-top text-small font-normal whitespace-nowrap text-muted-foreground tabular-nums">
                    {hours(half)}
                  </th>
                  {days.map((d, day) => {
                    const { codes, other } = place(day, half);
                    return (
                      // The height of a cell: `h-px` lets what is in it fill the row
                      <td key={d} className="h-px p-0 align-top">
                        <div className="flex h-full min-h-31 flex-col gap-1.5">
                          {codes.length || other.length ? (
                            blocks(codes, other)
                          ) : own ? (
                            <button
                              type="button"
                              aria-label={add(day, half)}
                              onClick={() => own.onAdd(main)}
                              className="group/free flex flex-1 items-center justify-center gap-1 rounded-md bg-muted px-1 text-detail font-semibold text-link focus-visible:outline-2"
                            >
                              <span className="flex items-center gap-1 opacity-0 transition-opacity duration-fast group-hover/free:opacity-100 group-focus-visible/free:opacity-100">
                                <Plus aria-hidden strokeWidth={1.75} className="size-4 shrink-0" />
                                {s.addCourse}
                              </span>
                            </button>
                          ) : (
                            <div className="flex-1 rounded-md bg-muted">
                              <span className="sr-only">{s.free}</span>
                            </div>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-col gap-5 lg:hidden">
            {used.map((day) => (
              <section key={day} aria-label={days[day]} className="flex flex-col gap-2">
                <h3 className="text-detail font-semibold">{days[day]}</h3>
                {halves.map((half) => {
                  const { codes, other } = place(day, half);
                  if (!codes.length && !other.length) return null;
                  return (
                    <div key={half} className="flex gap-3">
                      <p className="w-11 shrink-0 pt-2 text-small text-muted-foreground tabular-nums">{hours(half)}</p>
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">{blocks(codes, other)}</div>
                    </div>
                  );
                })}
              </section>
            ))}
            {!used.length && <p className="text-detail text-muted-foreground">{s.weekEmpty}</p>}
          </div>
          <p className="pt-3 text-detail text-muted-foreground lg:pt-2">{foot}</p>
        </div>
        {own && (
          <AddRow onClick={() => own.onAdd(main)} className="bg-card lg:hidden">
            {over ? s.addTookCourse : s.addCourse}
          </AddRow>
        )}
      </div>
      <div className="flex flex-col gap-4">
        {side}
        {(!clash || shorts.length > 0) && (
          <section className="flex flex-col gap-3.5 rounded-xl border bg-card p-4 lg:p-5">
            {!clash && (
              <div className="flex gap-3">
                <Signal kind={count ? "good" : "tip"} />
                <div className="flex min-w-0 flex-col gap-1">
                  <h3 className="text-body font-semibold">{count ? s.weekGood : s.weekEmpty}</h3>
                  <p className="text-detail text-muted-foreground">{count ? fill(s.weekSum, { courses: plural(s, "courses", count), n: ectsText(ects, locale) }) : own ? s.weekEmptyText : null}</p>
                </div>
              </div>
            )}
            {shorts.map((t) => (
              <ShortPeriod key={t} title={capital(fill(s.threeWeeks, { month: termName(t, locale).split(" ")[0] }))} s={s}>
                {inTerm(t).map((i) => (
                  <CourseItem key={i.item_id} item={i} term={t} info={info} issues={issues} part={category[i.item_id]} menu={own?.menu(i, t)} s={s} locale={locale} />
                ))}
              </ShortPeriod>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
