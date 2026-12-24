import type { ReactNode } from "react";
import type { Course } from "@/lib/api/client";
import { answersOf, answerTerms, firstOwnTerm, isNewCourse, oldCodes, peopleGraded, type Term, total } from "@/lib/course";
import { countText, fill, fixed, percent, termLabel } from "@/lib/format";
import { gradeView } from "@/lib/grades";
import type { I18n } from "@/lib/i18n";
import type { MetricLimits } from "@/lib/levels";
import type { Thresholds } from "@/lib/thresholds";
import { Card, Note, Small } from "./card";
import { answered, Answers, AnswersSpan, Averages, Terms, WorkloadCard } from "./number-cards";

/** The tab "Student evaluations": every answer (CRS-06), for all terms or one, and the results of every term. */
export function EvaluationsTab({ c, term, base, i18n, thresholds, limits }: { c: Course; term?: string; base: string; i18n: I18n; thresholds: Thresholds; limits: readonly MetricLimits[] }) {
  const { t, tag, parts } = i18n;
  const w = t.coursePage;
  const history = c.stats?.history ?? [];
  const asked = answerTerms(history);
  const chosen = asked.find((x) => x.term === term);
  const terms = chosen ? [chosen] : asked;
  const n = asked.length ? answered(terms) : 0;
  const few = n < thresholds.minShareN;
  return (
    <div className="group/terms flex flex-col gap-4 lg:gap-5">
      <Card
        id="evaluations"
        title={w.answered}
        side={asked.length > 0 && <Terms terms={asked} chosen={chosen} base={base} all={countText(answered(asked), parts.answers, tag)} title={w.answersFrom} i18n={i18n} />}
      >
        {n === 0 ? (
          chosen ? (
            <Note title={w.noAnswers} text={fill(w.noAnswersTerm, { term: termLabel(chosen.term, t.periods) })} />
          ) : isNewCourse(c) ? (
            <Note title={w.noAnswers} text={w.noAnswersText} />
          ) : (
            <Note title={w.noAnswersOld.title} text={c.discontinued ? `${w.gone.title}.` : w.noAnswersOld.text} />
          )
        ) : few ? (
          <Note title={w.fewAnswers} text={countText(n, w.fewAnswersText, tag)} />
        ) : (
          <div className="flex flex-col gap-4 transition-opacity duration-fast group-has-[[data-pending]]/terms:opacity-45">
            <Answers terms={terms} i18n={i18n} thresholds={thresholds} />
            <Averages terms={terms} i18n={i18n} thresholds={thresholds} />
            <AnswersSpan n={n} terms={terms} i18n={i18n} />
          </div>
        )}
      </Card>
      {total(answersOf(terms, "workload")) > 0 && <WorkloadCard c={c} terms={terms} average i18n={i18n} thresholds={thresholds} limits={limits} />}
      <EveryTerm c={c} history={history} i18n={i18n} thresholds={thresholds} />
    </div>
  );
}

const NUMBER = "py-2.5 pl-3 text-right whitespace-nowrap";

/** The results of every term (CRS-04). On a phone the sign-ups stand under the term. */
function EveryTerm({ c, history, i18n, thresholds }: { c: Course; history: readonly Term[]; i18n: I18n; thresholds: Thresholds }) {
  const { t, tag, parts } = i18n;
  const w = t.coursePage;
  const rows = [...history].reverse().filter((h) => h.grade_state !== "no_data" || h.students);
  if (rows.length === 0) return null;
  const old = oldCodes(rows);
  const first = firstOwnTerm(history);
  const name = (h: Term) => termLabel(h.term, t.periods);
  return (
    <Card id="terms" title={w.everyTerm}>
      <table className="-mt-1 w-full border-collapse text-detail">
        <caption className="sr-only">{w.everyTermLabel}</caption>
        <thead>
          <tr className="text-small text-muted-foreground">
            <th scope="col" className="pb-2.5 text-left font-normal">
              {w.th.term}
            </th>
            <th scope="col" className="pb-2.5 pl-3 text-right font-normal max-lg:hidden">
              {w.th.signUps}
            </th>
            <th scope="col" className="pb-2.5 pl-3 text-right font-normal">
              {w.th.average}
            </th>
            <th scope="col" className="pb-2.5 pl-3 text-right font-normal">
              {w.th.passed}
            </th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((h) => {
            const view = gradeView({ state: h.grade_state, students: peopleGraded([h], h.students), avg_grade: h.avg_grade, pass_pct: h.pass_pct }, thresholds.minShareN);
            const why = view === "hidden" ? parts.tile.hidden : view === "few" ? parts.tile.few : view === "none" ? parts.tile.none : null;
            const signUps = h.students == null ? null : h.students.toLocaleString(tag);
            let average: ReactNode = <strong className="font-semibold">{fixed(h.avg_grade, 1, tag)}</strong>;
            if (view === "pass_fail" || (view === "shown" && h.avg_grade == null)) average = <span className="text-muted-foreground">{w.scales["pass/fail"]}</span>;
            return (
              <tr key={`${h.term}-${h.inherited_from_code ?? ""}-${h.reexam_only}`} className="border-t">
                <th scope="row" className="py-2.5 text-left font-semibold">
                  {name(h)}
                  {h.reexam_only && <span className="font-normal text-muted-foreground"> ({w.reexam})</span>}
                  {signUps && <span className="block text-small font-normal text-muted-foreground lg:hidden">{countText(h.students!, parts.signUps, tag)}</span>}
                </th>
                <td className={`${NUMBER} max-lg:hidden`}>{signUps}</td>
                {why ? (
                  <td colSpan={2} className={`${NUMBER} text-muted-foreground`}>
                    {why}
                  </td>
                ) : (
                  <>
                    <td className={NUMBER}>{average}</td>
                    <td className={NUMBER}>{percent(h.pass_pct, tag)}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {old.length > 0 && <Small>{first ? fill(w.firstTerm, { term: termLabel(first, t.periods), code: c.code, old: old.join(", ") }) : fill(w.withOld, { old: old.join(", ") })}</Small>}
    </Card>
  );
}
