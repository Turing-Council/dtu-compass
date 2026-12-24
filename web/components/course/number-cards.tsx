import type { ReactNode } from "react";
import { AnswerRow } from "@/components/answer-row";
import { GradeChart } from "@/components/grade-distribution";
import { Key } from "@/components/key";
import { shareText, SplitBar } from "@/components/split-bar";
import { WorkloadTag } from "@/components/workload-tag";
import type { Course } from "@/lib/api/client";
import { answersOf, averageAnswer, gradeList, gradeTerms, isNewCourse, oldCodes, peopleGraded, resultsOf, type Term, termSpan, timeParts, total } from "@/lib/course";
import { countText, ects, fill, fixed, termLabel } from "@/lib/format";
import { gradeView, percentShares } from "@/lib/grades";
import type { I18n } from "@/lib/i18n";
import type { MetricLimits } from "@/lib/levels";
import type { Thresholds } from "@/lib/thresholds";
import { Card, Note, Small } from "./card";
import { TermMenu } from "./term-menu";

type Shared = { c: Course; i18n: I18n; thresholds: Thresholds; limits: readonly MetricLimits[] };

const spanWords = ({ t }: I18n) => ({ ...t.coursePage.span, periodsIn: t.parts.periodsIn });

/** "All terms ⌄": every term is an address of its own (`?term=2025-spring`). Nothing to choose from with one term. */
export function Terms({ terms, chosen, base, all, title, i18n }: { terms: readonly Term[]; chosen?: Term; base: string; all: string; title: string; i18n: I18n }) {
  const { t } = i18n;
  const w = t.coursePage;
  if (terms.length < 2) return null;
  const text = chosen ? termLabel(chosen.term, t.periods) : w.allTerms;
  return (
    <TermMenu
      look="button"
      align="end"
      stay
      text={text}
      aria={fill(w.chooseTerm, { term: text })}
      title={title}
      closeLabel={w.close}
      loading={w.loading}
      links={[
        { href: base, label: w.allTerms, end: all, current: !chosen },
        ...terms.map((x) => ({ href: `${base}?term=${x.term}`, label: termLabel(x.term, t.periods), current: x === chosen })),
      ]}
    />
  );
}

/** What stays pale while another term is on its way (`TermMenu`). */
const PALE = "transition-opacity duration-fast group-has-[[data-pending]]/terms:opacity-45";

/** How the grades are spread, for all terms or for one (CRS-04). */
export function GradesCard({ c, term, base, i18n, thresholds }: Omit<Shared, "limits"> & { term?: string; base: string }) {
  const { t, tag, parts } = i18n;
  const w = t.coursePage;
  const history = c.stats?.history ?? [];
  const terms = gradeTerms(history);
  const chosen = terms.find((x) => x.term === term);
  const list = chosen ? [chosen] : history;
  const grade = chosen ? { state: chosen.grade_state, students: chosen.students, avg_grade: chosen.avg_grade, pass_pct: chosen.pass_pct } : c.stats?.grade;
  const people = peopleGraded(list, grade?.students ?? null);
  const view = grade ? gradeView({ ...grade, students: people }, thresholds.minShareN) : "none";
  const r = resultsOf(list);
  const withResults = list.filter((x) => x.grade_counts);
  const gradesText = (n: number) => countText(n, parts.grades, tag);
  const span = termSpan(withResults, spanWords(i18n), true);
  const plainSpan = termSpan(withResults, spanWords(i18n));
  const old = oldCodes(withResults);
  const fewGrades = view === "shown" && r.graded > 0 && r.graded < thresholds.fewResponses;

  let body: ReactNode;
  if (fewGrades && r.counts)
    body = (
      <>
        <Note title={countText(r.graded, w.fewGrades, tag)} text={fill(w.fewGradesText, { list: gradeList(r.counts, { got: w.got, and: w.teachingWords.and }, tag) })} />
        <Small>{fill(w.gradesOnly, { grades: gradesText(r.graded), span: plainSpan })}</Small>
      </>
    );
  else if (view === "shown" || view === "pass_fail")
    body = (
      <>
        <GradeChart view={view} counts={r.counts} students={grade?.students ?? null} passPct={grade?.pass_pct} labels={parts} />
        <div className="flex flex-col gap-2.5">
          <h3 className="text-detail font-semibold">{w.everyone}</h3>
          <SplitBar
            labels={parts}
            parts={[
              { kind: "passed", count: r.passed },
              { kind: "failed", count: r.failed },
              { kind: "absent", count: r.absent },
            ]}
          />
        </div>
        <Small>
          {view === "pass_fail"
            ? fill(w.signUpsOnly, { signUps: countText(r.signUps, parts.signUps, tag), span: plainSpan })
            : `${fill(w.bars, { grades: gradesText(r.graded) })} ${fill(old.length ? w.signUpsOld : w.signUps, { n: r.signUps.toLocaleString(tag), span: withResults.length === 1 ? fill(w.in, { term: plainSpan }) : span, codes: old.join(", ") })}`}
        </Small>
      </>
    );
  else if (view === "none" && !isNewCourse(c)) body = <Note title={parts.tile.never.avg_grade} />;
  else body = <GradeChart view={view} counts={null} students={people} labels={parts} />;

  return (
    <Card
      id="grades"
      title={w.grades}
      className="group/terms"
      side={
        <Terms terms={terms} chosen={chosen} base={base} all={allGrades(c, i18n)} title={w.gradesFrom} i18n={i18n} />
      }
    >
      <div className={`flex flex-col gap-4 ${PALE}`}>{body}</div>
    </Card>
  );
}

/** "4,845 grades", or how many signed up when the course is pass or fail. */
function allGrades(c: Course, { tag, parts }: I18n): string {
  const { graded, signUps } = resultsOf(c.stats?.history ?? []);
  return graded > 0 ? countText(graded, parts.grades, tag) : signUps > 0 ? countText(signUps, parts.signUps, tag) : "";
}

/** "1,318 answers, 2021 to 2026." */
export function AnswersSpan({ n, terms, i18n }: { n: number; terms: readonly Term[]; i18n: I18n }) {
  return <Small>{fill(i18n.t.coursePage.answersSpan, { answers: countText(n, i18n.parts.answers, i18n.tag), span: termSpan(terms, spanWords(i18n)) })}</Small>;
}

/** How much time students used, next to the ECTS (CRS-05). `average`: with the number, for the tab about the answers. */
export function WorkloadCard({ c, terms, average, i18n, thresholds, limits }: Shared & { terms: readonly Term[]; average?: boolean }) {
  const { t, tag, parts, locale } = i18n;
  const w = t.coursePage;
  const asked = terms.filter((x) => x.answer_counts.workload);
  const counts = answersOf(asked, "workload");
  const n = total(counts);
  if (!counts || n === 0) return null;
  const few = n < thresholds.minShareN;
  const time = timeParts(counts);
  const shares = percentShares(time.map((x) => x.count));
  const top = shares.indexOf(Math.max(...shares));
  // The sentence says what most students say; "more time" when it is as many as another.
  const most = shares[2] === shares[top] ? 2 : top;
  // All terms: the server's own average, so this card and the number tile never differ.
  const every = asked.length === (c.stats?.history ?? []).filter((x) => x.answer_counts.workload).length;
  const mean = (every && c.stats?.evaluations.workload.average) || averageAnswer(counts);
  const work = ects(c.ects, tag);
  return (
    <Card id="workload" title={w.workload} side={!few && <WorkloadTag value={mean} answers={answered(asked)} limits={limits} labels={parts} long />}>
      {few ? (
        <Note title={w.fewAnswers} text={countText(n, w.fewAnswersText, tag)} />
      ) : (
        <div className={`flex flex-col gap-4 ${PALE}`}>
          <p className="text-body">
            {average ? (
              <Bold text={fill(work ? w.workloadAverage : w.workloadAverageNoEcts, { ects: work ?? "" })} values={{ n: fixed(mean, 1, tag)! }} />
            ) : (
              <>
                {fill(work ? w.workloadText : w.workloadTextNoEcts, { ects: work ?? "" })}{" "}
                <strong className="font-semibold">{fill([w.workloadLess, w.workloadAsExpected, w.workloadMore][most], { share: shareText(time[most].count, shares[most], locale) })}</strong>
              </>
            )}
          </p>
          <SplitBar labels={parts} parts={time} />
          <AnswersSpan n={n} terms={asked} i18n={i18n} />
        </div>
      )}
    </Card>
  );
}

/** A text with `{name}` in it, where the values are bold. */
export function Bold({ text, values }: { text: string; values: Record<string, string> }) {
  return text.split(/\{(\w+)\}/).map((piece, i) =>
    i % 2 && piece in values ? (
      <strong key={i} className="font-semibold tabular-nums">
        {values[piece]}
      </strong>
    ) : (
      piece
    ),
  );
}

const QUESTIONS = ["learning", "motivation", "feedback"] as const;

/** The three questions about the course, each as one bar, and what the colours mean. */
export function Answers({ terms, i18n, thresholds }: { terms: readonly Term[]; i18n: I18n; thresholds: Thresholds }) {
  const { t, parts } = i18n;
  const w = t.coursePage;
  return (
    <div className="flex flex-col gap-4">
      <div>
        {QUESTIONS.map((q) => {
          const counts = answersOf(terms, q);
          return counts && <AnswerRow key={q} question={w.questions[q]} counts={counts} minAnswers={thresholds.minShareN} labels={parts} />;
        })}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {w.scale.map((word, i) => (
          <li key={word}>
            <Key mark={`scale-${i + 1}` as "scale-1"}>{word}</Key>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** How many people answered: not everyone answers every question, so the question with the most. */
export const answered = (terms: readonly Term[]) => Math.max(...QUESTIONS.map((q) => total(answersOf(terms, q))));

/** "Average out of 5: learning 4.1, motivation 3.5, feedback 3.7." */
export function Averages({ terms, i18n, thresholds }: { terms: readonly Term[]; i18n: I18n; thresholds: Thresholds }) {
  const w = i18n.t.coursePage.averages;
  const known = QUESTIONS.flatMap((q) => {
    const counts = answersOf(terms, q);
    const mean = averageAnswer(counts);
    return mean == null || total(counts) < thresholds.minShareN ? [] : [{ q, mean: fixed(mean, 1, i18n.tag) }];
  });
  if (known.length === 0) return null;
  return (
    <p className="text-body">
      {w.text}{" "}
      {known.map(({ q, mean }, i) => (
        <span key={q}>
          {w[q]} <strong className="font-semibold tabular-nums">{mean}</strong>
          {i < known.length - 1 ? ", " : "."}
        </span>
      ))}
    </p>
  );
}
