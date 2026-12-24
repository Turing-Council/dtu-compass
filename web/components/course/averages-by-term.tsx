import { averageScale, joined, peopleGraded, type Term, termInside } from "@/lib/course";
import { countText, fill, fixed, termLabel } from "@/lib/format";
import { gradeTotal } from "@/lib/grades";
import type { I18n } from "@/lib/i18n";
import { Card, Small } from "./card";

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The average of every term as one line, with what is usual at DTU above or below it. Drawn on the server. The first and the
 * last value are written; a screen reader gets all of them as one sentence. Terms with too few grades are not in it, and with fewer than two averages
 * there is no line.
 */
export function AveragesByTerm({ history, minStudents, usual, i18n }: { history: readonly Term[]; /** `thresholds.minShareN` */ minStudents: number; usual: number | null; i18n: I18n }) {
  const { t, tag, parts } = i18n;
  const w = t.coursePage;
  const terms = history.filter((x): x is Term & { avg_grade: number } => x.avg_grade != null && (peopleGraded([x], x.students) ?? minStudents) >= minStudents);
  if (terms.length < 2) return null;
  const { at, lines } = averageScale(terms.map((x) => x.avg_grade), usual);
  const n = terms.length;
  const x = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => (1 - at(v)) * 100;
  const text = (v: number) => fixed(v, 1, tag)!;
  const usualText = usual == null ? "" : fill(w.usual, { n: text(usual) });
  const grades = terms.reduce((sum, h) => sum + (h.grade_counts ? gradeTotal(h.grade_counts) : 0), 0);
  // Terms that were only pass or fail are missing from the line: say so.
  const noAverage = history.filter((h) => h.avg_grade == null && h.pass_pct != null).map((h) => termInside(h.term, parts.periodsIn));
  const short = (term: string) => fill(w.termShort[term.slice(5)] ?? term, { y: term.slice(2, 4) });
  // Labels never touch: with many terms every second one, counted from the newest.
  const step = Math.ceil(n / 11);
  // A value stands on the side of its point where the line is not.
  const below = (i: number) => {
    const next = terms[i === 0 ? 1 : i - 1].avg_grade;
    return next >= terms[i].avg_grade;
  };
  return (
    <Card id="average-by-term" title={w.byTerm} className="max-lg:hidden">
      <div
        role="img"
        aria-label={fill(w.byTermAria, { list: terms.map((h) => `${termLabel(h.term, t.periods)} ${text(h.avg_grade)}`).join(", "), usual: usualText })}
        className="flex flex-col gap-2 text-small tabular-nums"
      >
        <div className="relative mt-5 ml-7 h-40">
          {lines.map((v) => (
            <span key={v} className="absolute inset-x-0 border-t" style={{ top: `${y(v)}%` }}>
              <span className="absolute -top-[0.5625rem] -left-7 text-muted-foreground">{v}</span>
            </span>
          ))}
          {usual != null && (
            <span className="absolute inset-x-0 border-t border-dashed border-input" style={{ top: `${y(usual)}%` }}>
              <span className="absolute right-3 bottom-0.5 text-muted-foreground">{usualText}</span>
            </span>
          )}
          <div className="absolute inset-y-0 right-10 left-4">
            <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              <polyline points={terms.map((h, i) => `${x(i)},${y(h.avg_grade)}`).join(" ")} fill="none" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="stroke-chart-pass" />
            </svg>
            {terms.map((h, i) => (
              <span key={h.term} title={`${termLabel(h.term, t.periods)}: ${text(h.avg_grade)}`} className="absolute size-2 -translate-1/2 rounded-full bg-chart-pass" style={{ left: `${x(i)}%`, top: `${y(h.avg_grade)}%` }}>
                {(i === 0 || i === n - 1) && <span className={`absolute left-1/2 -translate-x-1/2 text-detail font-semibold ${below(i) ? "top-2" : "bottom-2.5"}`}>{text(h.avg_grade)}</span>}
              </span>
            ))}
          </div>
        </div>
        <div className="relative mr-10 ml-11 h-5 text-muted-foreground">
          {terms.map(
            (h, i) =>
              (n - 1 - i) % step === 0 && (
                <span key={h.term} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(i)}%` }}>
                  {short(h.term)}
                </span>
              ),
          )}
        </div>
      </div>
      <Small>
        {fill(w.byTermNote, { grades: countText(grades, parts.grades, tag) })}
        {noAverage.length > 0 && ` ${fill(w.wasPassFail[noAverage.length === 1 ? 0 : 1], { terms: upper(joined(noAverage, w.teachingWords.and)) })}`}
      </Small>
    </Card>
  );
}
