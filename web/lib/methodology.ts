// How it's calculated (ADM-01): the text of its sections, and what is worked out from the API's answers. Pure: no
// framework imports, tested in tests/methodology.test.mjs. The formulas and the limits are never written here: they come
// from get_dataset_info (backend/dtuca/domain/formulas.py, metrics.py) and stand in the section their id starts with.
import type { components } from "./api/schema";
import { fixed } from "./format.ts";
import type { Locale, Section } from "./i18n";
import { level, type MetricLimits } from "./levels.ts";

type Schemas = components["schemas"];
type Formula = Schemas["FormulaOut"];
export type FormulaText = { id: string; name: string; text: string; formula?: string };

/** In the list of formulas for assistants, but the section's own text says it already. */
const SAID_IN_TEXT = ["grades.pooling", "evaluations.pooling", "levels.words"];

/** The formulas of one section (`best-value` → `best_value.*`): the words, and the last line as the formula itself. */
export function formulasOf(formulas: readonly Formula[], section: string, locale: Locale): FormulaText[] {
  return formulas
    .filter((f) => f.id.split(".")[0] === section.replace("-", "_") && !SAID_IN_TEXT.includes(f.id))
    .map((f) => {
      const [text, formula] = (locale === "da" ? f.formula_da : f.formula_en).split("\n");
      return { id: f.id, name: locale === "da" ? f.name_da : f.name_en, text, formula };
    });
}

const percent = (n: string, tag: string) => (tag.startsWith("da") ? `${n}\u00a0%` : `${n}%`);

export type TableText = { rows: Record<MetricLimits["metric"], string>; upTo: (n: string) => string; from: (n: string) => string; light: (n: string) => string; heavy: (n: string) => string };

/** The rows of the table with the limits: name, low, usual, high. */
export function limitRows(limits: readonly MetricLimits[], t: TableText, tag: string): [name: string, low: string, usual: string, high: string][] {
  return limits.map((l) => {
    const n = (v: number) => (l.metric === "pass_pct" ? percent(fixed(v, l.decimals, tag)!, tag) : fixed(v, l.decimals, tag)!);
    const [low, high] = l.metric === "workload" ? [t.light, t.heavy] : [t.upTo, t.from];
    return [t.rows[l.metric], low(n(l.low_max)), n(l.usual), high(n(l.high_min))];
  });
}

/** The course whose numbers stand under the formulas. */
export const EXAMPLE_COURSE = "02451";
const GRADES = { "12": 12, "10": 10, "7": 7, "4": 4, "02": 2, "00": 0, "-3": -3 } as const;

export type ExampleText = {
  words: Record<"low" | "normal" | "high" | "light" | "heavy", string>;
  shown: (n: string) => string;
  is: (word: string) => string;
  passed: (share: string, all: string) => string;
  perTerm: (n: string) => string;
};

/** The numbers of a real course under the formulas, by formula id. A number the course doesn't have is left out (CAT-11). */
export function examples(course: Pick<Schemas["CourseOut"], "code" | "stats"> | null, limits: readonly MetricLimits[], t: ExampleText, tag: string): Record<string, string> {
  const s = course?.stats;
  if (!s) return {};
  const int = (n: number) => n.toLocaleString(tag);
  const word = (metric: MetricLimits["metric"], value: number, sample: number | null) => {
    const l = level(limits, metric, value, sample);
    if (l === null || l === "small_sample") return [];
    return [t.is(t.words[metric !== "workload" || l === "normal" ? l : l === "low" ? "light" : "heavy"])];
  };
  const average = (metric: "avg_grade" | "rating" | "workload", value: number | null | undefined, sample: number | null, sum = "") =>
    value == null ? null : [`${sum}${fixed(value, 2, tag)}`, t.shown(fixed(value, 1, tag)!), ...word(metric, value, sample)].join(", ");

  // The division behind the average, only when it gives the number the site shows.
  let sum = 0;
  let graded = 0;
  for (const term of s.history)
    for (const [grade, value] of Object.entries(GRADES)) {
      const n = term.grade_counts?.[grade as keyof typeof GRADES] ?? 0;
      sum += n * value;
      graded += n;
    }
  const adds = graded > 0 && s.grade.avg_grade != null && Math.abs(sum / graded - s.grade.avg_grade) < 0.006;

  const { grade, evaluations } = s;
  const found: Record<string, string | null> = {
    "grades.average": average("avg_grade", grade.avg_grade, grade.students, adds ? `${int(sum)} ÷ ${int(graded)} = ` : ""),
    "grades.rates":
      grade.pass_pct == null || grade.students == null
        ? null
        : [t.passed(percent(fixed(grade.pass_pct, 0, tag)!, tag), int(grade.students)), ...word("pass_pct", grade.pass_pct, grade.students)].join(", "),
    "evaluations.rating": average("rating", evaluations.rating.average, s.votes),
    "workload.average": average("workload", evaluations.workload.average, s.votes),
    "students.per_term": s.students_per_term == null ? null : t.perTerm(int(s.students_per_term)),
  };
  return Object.fromEntries(Object.entries(found).flatMap(([id, text]) => (text ? [[id, `${course.code}: ${text}`]] : [])));
}

/** `{n}`: the smallest sample that gets a word, from `metric_limits`. */
export const METHODOLOGY_PROSE: Record<Locale, Section[]> = {
  en: [
    {
      id: "grades",
      title: "Grades",
      paras: [
        "DTU publishes how many students got each grade in each exam term, on karakterer.dtu.dk. We add up the students from all terms first, then calculate.",
        "Absent: signed up but got no grade. They did not come, were sick or were not approved for the exam.",
      ],
    },
    {
      id: "levels",
      title: "Low and high",
      paras: [
        "These words compare a course with all DTU courses. Low and Light are about the lowest quarter of the courses, High and Heavy are about the highest quarter. The rest is Normal. “Usual” is the course in the middle: half of the courses are above it and half are below.",
        "The limits are the same for bachelor's and master's courses. We compare the number you see on the page. Heavy means that a course takes a lot of time, not that it is difficult.",
        "A number needs at least {n} grades or answers to get a word. Below that it says “Small sample”.",
      ],
    },
    { id: "hidden", title: "Hidden and too few", paras: ["A few students say little about a course, so we are careful with small groups."] },
    {
      id: "evaluations",
      title: "Evaluations",
      paras: ["After a course, students answer questions from 1 to 5 on evaluering.dtu.dk. We add up the answers from all terms, so a term with more answers counts more."],
    },
    { id: "workload", title: "Workload", paras: ["How much time students spent on a course, compared with its ECTS points."] },
    { id: "students", title: "Students per term", paras: ["A course can have a big exam in one term and a small re-exam in the next. We only count the terms when the course really ran."] },
    { id: "best-value", title: "Best value", paras: ["A way to sort courses. A high rating and a light workload come first."] },
    {
      id: "limits",
      title: "What the numbers can't tell you",
      paras: ["The numbers are about students who took the course before you. Teachers, exams and content change. Use the numbers to compare and to ask better questions, not as a promise."],
    },
  ],
  da: [
    {
      id: "grades",
      title: "Karakterer",
      paras: [
        "DTU offentliggør på karakterer.dtu.dk, hvor mange studerende der fik hver karakter i hver eksamenstermin. Vi lægger de studerende fra alle terminer sammen først og regner bagefter.",
        "Fraværende: tilmeldt, men uden karakter. De kom ikke, var syge eller blev ikke godkendt til eksamen.",
      ],
    },
    {
      id: "levels",
      title: "Lav og høj",
      paras: [
        "Ordene sammenligner et kursus med alle kurser på DTU. Lav og Let er omkring den laveste fjerdedel af kurserne, Høj og Tung er omkring den højeste fjerdedel. Resten er Normal. “Normalt” er kurset i midten: halvdelen af kurserne ligger over det og halvdelen under.",
        "Grænserne er de samme for bachelor- og kandidatkurser. Vi sammenligner det tal, du ser på siden. Tung betyder, at et kursus tager meget tid, ikke at det er svært.",
        "Et tal skal have mindst {n} karakterer eller svar for at få et ord. Under det står der “Lille stikprøve”.",
      ],
    },
    { id: "hidden", title: "Skjult og for få", paras: ["Få studerende siger lidt om et kursus, så vi er forsigtige med små grupper."] },
    {
      id: "evaluations",
      title: "Evalueringer",
      paras: ["Efter et kursus svarer de studerende på spørgsmål fra 1 til 5 på evaluering.dtu.dk. Vi lægger svarene fra alle terminer sammen, så en termin med flere svar tæller mere."],
    },
    { id: "workload", title: "Arbejdsbyrde", paras: ["Hvor meget tid de studerende brugte på et kursus sammenlignet med dets ECTS-point."] },
    { id: "students", title: "Studerende pr. termin", paras: ["Et kursus kan have en stor eksamen i én termin og en lille reeksamen i den næste. Vi tæller kun de terminer, hvor kurset rigtigt kørte."] },
    { id: "best-value", title: "Bedste værdi", paras: ["En måde at sortere kurser på. En høj vurdering og en let arbejdsbyrde kommer først."] },
    {
      id: "limits",
      title: "Hvad tallene ikke kan fortælle dig",
      paras: ["Tallene handler om studerende, der tog kurset før dig. Undervisere, eksamener og indhold ændrer sig. Brug tallene til at sammenligne og til at stille bedre spørgsmål, ikke som et løfte."],
    },
  ],
};
