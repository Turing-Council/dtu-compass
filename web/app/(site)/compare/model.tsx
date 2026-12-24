import { Fragment, type ReactNode } from "react";
import { ComparedTag } from "@/components/compared-tag";
import { GradeBars } from "@/components/grade-distribution";
import { keepTimes } from "@/components/keep-times";
import { WorkloadTag } from "@/components/workload-tag";
import type { Course, Schemas } from "@/lib/api/client";
import { allSame } from "@/lib/compare-view";
import { countText, ects, fill, fixed, percent, whenParts } from "@/lib/format";
import { gradeView, sumGrades } from "@/lib/grades";
import type { Dict, PartLabels } from "@/lib/i18n";
import { level, type MetricLimits } from "@/lib/levels";

export type Line = {
  id: string;
  label: string;
  /** "Usual at DTU: 3.4" */
  note?: string;
  /** One cell per course, in their order. */
  cells: ReactNode[];
  /** Every course says the same: "Only show what differs" hides the line. */
  same: boolean;
  /** How the sentence "The same for all: …" says it; left out when there is nothing to say. */
  phrase?: string;
};
export type Group = { id: string; title: string; lines: Line[] };

type Input = {
  courses: Course[];
  s: Dict["compare"];
  labels: PartLabels;
  /** The API's own values (levels, languages, campuses, exam forms, examiners) in the reader's words. */
  word: (value: string) => string;
  limits: readonly MetricLimits[];
  /** `thresholds.minShareN`: below it there are too few grades or answers to show a number. */
  minStudents: number;
  /** `thresholds.fewResponses`: below it the share who took more time is not shown, as on the course page. */
  fewResponses: number;
  /** `in_short.named`: the numbers the sentence names courses for. */
  named: Schemas["InShortOut"]["named"];
};

/** The line that shows each of those numbers. */
const LINE_OF: Record<string, string> = { avg_grade: "average", pass_pct: "pass", workload: "workload", rating: "rating" };

/** One value: what is compared (`key`), what is shown, and how the "same for all" sentence says it. */
type Cell = { key: string; node: ReactNode; phrase?: string };

/**
 * The lines of the comparison (PLAN-11), drawn here so no dictionary, limit or number rule is in the browser. Every
 * number and word comes from the parts the cards use.
 */
export function compareGroups({ courses, s, labels, word, limits, minStudents, fewResponses, named: told }: Input): Group[] {
  const { tag } = labels;
  const apart = new Set(told.map((metric) => LINE_OF[metric]));
  const usual = (metric: MetricLimits["metric"]) => {
    const value = limits.find((l) => l.metric === metric)?.usual;
    if (value == null) return undefined;
    return fill(labels.usual, { n: metric === "pass_pct" ? percent(value, tag)! : fixed(value, 1, tag)! });
  };

  /** Plain words; `null`: nothing to show. */
  const plain = (value: string | null | undefined, missing = s.notGiven, phrase?: string): Cell =>
    value ? { key: value, node: <span className="text-body">{keepTimes(value)}</span>, phrase: phrase ?? value } : quiet(missing);
  const quiet = (text: string): Cell => ({ key: `~${text}`, node: <span className="text-detail text-muted-foreground">{text}</span> });
  const number = (value: string, extra?: ReactNode): Cell => ({
    key: value,
    node: (
      <>
        <span className="text-number-sm tabular-nums">{value}</span>
        {extra}
      </>
    ),
    phrase: value,
  });

  const line = (id: string, label: string, cell: (c: Course) => Cell, note?: string, named = true): Line => {
    const cells = courses.map(cell);
    // A line "In short" names a course for is never the same, however alike the words are.
    const same = allSame(cells.map((c) => c.key)) && !apart.has(id);
    const said = cells[0]?.phrase;
    return { id, label, note, cells: cells.map((c, i) => <Fragment key={courses[i].code}>{c.node}</Fragment>), same, phrase: same && said ? (named ? said : `${label.toLocaleLowerCase(tag)}: ${said.toLocaleLowerCase(tag)}`) : undefined };
  };

  const grades = (c: Course) => {
    const g = c.stats?.grade;
    const view = g ? gradeView(g, minStudents) : ("none" as const);
    return { g, view, missing: view === "hidden" ? s.hidden : view === "few" ? s.few : s.noData };
  };
  const gradeNumber = (metric: "avg_grade" | "pass_pct", c: Course): Cell => {
    const { g, view, missing } = grades(c);
    if (metric === "avg_grade" && view === "pass_fail") return quiet(s.passFail);
    const value = view === "shown" || view === "pass_fail" ? (metric === "avg_grade" ? fixed(g!.avg_grade, 1, tag) : percent(g!.pass_pct, tag)) : null;
    return value ? number(value, <ComparedTag metric={metric} value={g![metric]} sample={g!.students} limits={limits} labels={labels} hideNormal />) : quiet(missing);
  };
  /** A number from fewer answers than `min` is not shown: the cell says why. */
  const answered = (value: string | null, answers: number | null | undefined, extra?: ReactNode, min = minStudents): Cell =>
    value === null ? quiet(s.noData) : (answers ?? 0) < min ? quiet(s.few) : number(value, extra);
  const share = (key: "learning" | "motivation" | "feedback", c: Course): Cell => {
    const m = c.stats?.evaluations[key];
    return answered(percent(m?.share_4_5_pct, tag), m?.votes);
  };
  const workload = (c: Course): Cell => {
    const value = c.stats?.evaluations.workload.average;
    if (value == null) return quiet(s.noData);
    const answers = c.stats?.evaluations.workload.votes ?? null;
    if ((answers ?? 0) < minStudents) return quiet(s.few);
    const l = level(limits, "workload", value, answers);
    const words = l === "low" ? labels.lightLong : l === "normal" ? labels.normalLong : l === "high" ? labels.heavyLong : null;
    const cell = number(fixed(value, 1, tag)!, <WorkloadTag value={value} answers={answers} limits={limits} labels={labels} />);
    // The same word is the same answer: 3.8 and 4.0 are both heavy.
    return words ? { ...cell, key: words, phrase: words.toLocaleLowerCase(tag) } : cell;
  };
  const forms = (c: Course) => {
    const list = c.exam_forms.map(word).map((w, i) => (i ? w.toLocaleLowerCase(tag) : w));
    return list.length > 1 ? fill(s.and, { a: list.slice(0, -1).join(", "), b: list[list.length - 1] }) : (list[0] ?? null);
  };
  const aids = (c: Course) => (c.aids === "No aid" ? s.aidsNone : c.aids === "All aid" ? s.aidsAll : c.aids ? word(c.aids) : null);

  const campus = line("campus", s.rows.campus, (c) => plain(c.campus ? word(c.campus) : null));
  return [
    {
      id: "take",
      title: s.groups.take,
      lines: [
        line("when", s.rows.when, (c) => {
          if (c.discontinued) return quiet(s.stopped);
          const { periods, time } = whenParts(c, labels);
          return plain([periods, time].filter(Boolean).join(", "));
        }),
        line("ects", s.rows.ects, (c) => plain(ects(c.ects, tag), s.notGiven, `${ects(c.ects, tag)} ECTS`)),
        line("level", s.rows.level, (c) => plain(c.levels.map((l) => labels.levels[l] ?? word(l)).join(", "))),
        line("language", s.rows.language, (c) => plain(c.languages.map(word).join(", "))),
        // Campus is a line only when it differs; the same campus is only said with the others that are the same.
        campus,
      ],
    },
    {
      id: "hard",
      title: s.groups.hard,
      lines: [
        line("workload", labels.metrics.workload, workload, usual("workload")),
        line("overworked", s.rows.overworked, (c) => answered(percent(c.stats?.evaluations.overworked_pct, tag), c.stats?.evaluations.workload.votes, undefined, fewResponses), undefined, false),
        line("average", labels.metrics.avg_grade, (c) => gradeNumber("avg_grade", c), usual("avg_grade"), false),
        line("pass", labels.metrics.pass_pct, (c) => gradeNumber("pass_pct", c), usual("pass_pct"), false),
        line("grades", s.rows.grades, (c) => {
          const { view, missing } = grades(c);
          if (view === "pass_fail") return quiet(s.passFail);
          const counts = view === "shown" ? sumGrades(c.stats?.history.map((h) => h.grade_counts) ?? []) : null;
          // Two pictures are never "the same".
          return counts ? { key: c.code, node: <GradeBars counts={counts} labels={labels} /> } : quiet(missing);
        }),
        line("signups", s.rows.signUps, (c) => {
          const { g } = grades(c);
          if (g?.state === "hidden") return quiet(s.hidden);
          return g?.students == null ? quiet(s.noData) : plain(g.students.toLocaleString(tag));
        }, undefined, false),
      ],
    },
    {
      id: "think",
      title: s.groups.think,
      lines: [
        line("rating", labels.metrics.rating, (c) => {
          const value = c.stats?.evaluations.rating.average;
          // `stats.votes`: how many answered, the number the cards and "Answers from" say.
          const answers = c.stats?.votes ?? null;
          return answered(fixed(value, 1, tag), answers, <ComparedTag metric="rating" value={value ?? null} sample={answers} limits={limits} labels={labels} hideNormal />);
        }, usual("rating"), false),
        line("learned", s.rows.learned, (c) => share("learning", c), undefined, false),
        line("motivated", s.rows.motivated, (c) => share("motivation", c), undefined, false),
        line("feedback", s.rows.feedback, (c) => share("feedback", c), undefined, false),
        line("answers", s.rows.answers, (c) => (c.stats?.votes ? plain(countText(c.stats.votes, s.students, tag)) : quiet(s.noData)), undefined, false),
      ],
    },
    {
      id: "exam",
      title: s.groups.exam,
      lines: [
        line("form", s.rows.form, (c) => plain(forms(c)), undefined, false),
        line("aids", s.rows.aids, (c) => plain(aids(c)), undefined, false),
        line("examiner", s.rows.examiner, (c) => plain(c.examiner ? word(c.examiner) : null), undefined, false),
      ],
    },
  ];
}
