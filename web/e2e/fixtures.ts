// Fixture data for the mock API (e2e/mock-api.ts). Typed against the generated OpenAPI schema, so
// `pnpm typecheck` fails when the API contract changes under the fixtures.
// Fictional courses: every code starts with 00 (DTU uses none), so invented numbers are never
// attached to a real course (docs/design/README.md, "Sample data is fictional").
import type { components } from "../lib/api/schema";

type S = components["schemas"];

export const DATA_AS_OF: S["DataAsOf"] = { info: "2026-11-20", grades: "2026-09-01", evals: "2026-07-15" };

/** Integer split of `n` by `weights` (largest remainder), so fixture counts always add up. */
function split(n: number, weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (n * w) / total);
  const out = raw.map(Math.floor);
  let left = n - out.reduce((a, b) => a + b, 0);
  for (const i of raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]).map(([, i]) => i)) {
    if (left-- <= 0) break;
    out[i] += 1;
  }
  return out;
}

/** Answers 1..5 centred on `avg`. */
const answers = (votes: number, avg: number | null) =>
  avg === null || votes === 0 ? null : split(votes, [1, 2, 3, 4, 5].map((a) => Math.exp(-((a - avg) ** 2))));

function gradeCounts(students: number, fail: number, passFail = false): S["GradeCountsOut"] {
  const failed = Math.round((students * fail) / 100);
  const passed = students - failed;
  const zero = { "12": 0, "10": 0, "7": 0, "4": 0, "02": 0, "00": 0, "-3": 0 };
  if (passFail) return { ...zero, passed, failed, absent: Math.round(students * 0.05) };
  const [g12, g10, g7, g4, g02] = split(passed, [13, 22, 32, 20, 13]);
  const [g00, gm3] = split(failed, [7, 3]);
  return { "12": g12, "10": g10, "7": g7, "4": g4, "02": g02, "00": g00, "-3": gm3, passed: 0, failed: 0, absent: Math.round(students * 0.05) };
}

const metric = (average: number | null, votes: number, share: number | null = null): S["EvalMetric"] => ({
  average,
  votes: average === null ? 0 : votes,
  share_4_5_pct: average === null ? null : share,
});

function stats(o: {
  avg: number | null;
  pass: number | null;
  students: number | null;
  rating: number | null;
  workload: number | null;
  votes: number;
  history: S["TermHistory"][];
  hidden?: boolean;
  passFail?: boolean;
}): S["CourseStatsOut"] {
  const state: S["GradeState"] = o.hidden ? "hidden" : o.avg === null && o.pass === null ? "no_data" : "ok";
  const learning = o.rating === null ? null : Math.min(5, o.rating + 0.2);
  const motivation = o.rating === null ? null : o.rating - 0.1;
  const feedback = o.rating === null ? null : o.rating - 0.6;
  return {
    grade: {
      state,
      students: o.students,
      avg_grade: o.passFail ? null : o.avg,
      pass_fail_only: !!o.passFail,
      pass_pct: o.pass,
      fail_pct: o.pass === null ? null : 100 - o.pass,
      absent_pct: o.pass === null ? null : 6,
    },
    evaluations: {
      learning: metric(learning, o.votes, 78),
      motivation: metric(motivation, o.votes, 64),
      feedback: metric(feedback, o.votes, 41),
      workload: metric(o.workload, o.votes),
      rating: metric(o.rating, o.votes, 71),
      overworked_pct: o.workload === null ? null : Math.max(0, Math.round((o.workload - 2.5) * 20)),
      answer_counts: {
        learning: answers(o.votes, learning),
        motivation: answers(o.votes, motivation),
        feedback: answers(o.votes, feedback),
        workload: answers(o.votes, o.workload),
      },
    },
    votes: o.votes || null,
    students_per_term: o.students === null ? null : Math.round(o.students / Math.max(1, o.history.length)),
    terms_run: o.history.length,
    history: o.history,
  };
}

const term = (
  t: string,
  students: number | null,
  avg: number | null,
  fail: number | null,
  rating: number | null = null,
  votes: number | null = null,
  extra: Partial<S["TermHistory"]> & { passFail?: boolean } = {},
): S["TermHistory"] => {
  const { passFail, ...rest } = extra;
  const hidden = students !== null && students <= 3;
  return {
    term: t,
    grade_state: students === null ? "no_data" : hidden ? "hidden" : "ok",
    students: hidden ? null : students,
    avg_grade: hidden || passFail ? null : avg,
    pass_pct: hidden || fail === null ? null : 100 - fail,
    fail_pct: hidden ? null : fail,
    rating,
    workload: rating === null ? null : 3.4,
    votes,
    inherited_from_code: null,
    reexam_only: false,
    grades_hidden: hidden,
    grade_counts: students === null || hidden || fail === null ? null : gradeCounts(students, fail, passFail),
    answer_counts: {
      learning: answers(votes ?? 0, rating === null ? null : Math.min(5, rating + 0.2)),
      motivation: answers(votes ?? 0, rating),
      feedback: answers(votes ?? 0, rating === null ? null : rating - 0.6),
      workload: answers(votes ?? 0, rating === null ? null : 3.4),
    },
    ...rest,
  };
};

function course(c: Partial<S["CourseOut"]> & { code: string; title_en: string }): S["CourseOut"] {
  return {
    academic_year: "2026-2027",
    title_da: null,
    ects: 5,
    levels: ["BSc"],
    languages: ["English"],
    campus: "Lyngby",
    department_code: "01",
    department_name: "Example Department",
    offered_periods: ["autumn"],
    span_periods: 1,
    duration_weeks: 13,
    slots: [],
    schedule_groups: [],
    exam_forms: ["Written exam"],
    exam_slot: null,
    aids: "All aids",
    examiner: "External examiner",
    grading_scale: "7-step scale",
    point_lock_codes: [],
    previous_codes: [],
    discontinued: false,
    stats: stats({ avg: null, pass: null, students: null, rating: null, workload: null, votes: 0, history: [] }),
    teachers: [],
    prerequisites: [],
    prerequisite_hints: [],
    unlocks: [],
    replaced_by: [],
    available_years: ["2026-2027"],
    links: { kurser_url: `https://kurser.dtu.dk/course/2026-2027/${c.code}`, grades_url: null },
    text: {
      description_untrusted: null,
      objectives_untrusted: null,
      content_untrusted: null,
      remarks_untrusted: null,
      highlighted_untrusted: null,
      scope_and_form_untrusted: null,
      exam_untrusted: null,
    },
    ...c,
  };
}

export const COURSES: S["CourseOut"][] = [
  course({
    code: "00105",
    title_en: "Algorithms and Data Structures 1",
    title_da: "Algoritmer og datastrukturer 1",
    ects: 7.5,
    languages: ["Danish", "English"],
    department_code: "00",
    department_name: "Example Department of Computing",
    offered_periods: ["spring"],
    slots: ["F2A", "F2B"],
    exam_forms: ["Written exam", "Assignments"],
    exam_slot: "F2",
    aids: "Written works of reference are permitted",
    available_years: ["2026-2027", "2025-2026", "2024-2025"],
    links: { kurser_url: "https://kurser.dtu.dk/course/2026-2027/00105", grades_url: "https://karakterer.dtu.dk/Histogram/1/00105/Summer-2026" },
    teachers: [
      { person_id: "t-ab", name: "Astrid Bjerregaard", role: "main", profile_url: null },
      { person_id: "t-mn", name: "Mads Nørgaard Holm", role: "co", profile_url: null },
    ],
    prerequisites: [
      { kind: "mandatory", any_of: ["00101"] },
      { kind: "recommended", any_of: ["00102", "00103"] },
    ],
    prerequisite_hints: [{ kind: "academic", text_untrusted: "Basic programming in any language, and discrete mathematics." }],
    unlocks: [
      { code: "00110", kind: "mandatory" },
      { code: "00450", kind: "recommended" },
    ],
    stats: stats({
      avg: 6.8,
      pass: 84,
      students: 1712,
      rating: 4.1,
      workload: 3.6,
      votes: 812,
      history: [
        term("2023-spring", 402, 6.4, 18, 3.9, 190),
        term("2023-aug", 41, 3.1, 39, null, null, { reexam_only: true }),
        term("2024-spring", 431, 6.9, 15, 4.0, 205),
        term("2024-aug", 3, null, null),
        term("2025-spring", 447, 7.0, 14, 4.2, 214),
        term("2026-spring", 391, 6.9, 16, 4.3, 203),
      ],
    }),
    text: {
      description_untrusted:
        "<p>The course gives a thorough introduction to <strong>fundamental algorithms</strong> and data structures, and to analysing their running time.</p>",
      objectives_untrusted:
        "<p>A student who has met the objectives of the course will be able to:</p><ul><li>Describe and use basic data structures such as lists, stacks, queues, heaps and search trees.</li><li>Analyse the running time of an algorithm with asymptotic notation.</li><li>Design simple algorithms with divide and conquer.</li></ul>",
      content_untrusted: "<p>Sorting, searching, graphs, shortest paths, minimum spanning trees.</p><script>alert(1)</script>",
      remarks_untrusted: null,
      highlighted_untrusted: null,
      scope_and_form_untrusted: "<p>Lectures and exercises, 4 hours a week.</p>",
      exam_untrusted: "<p>4-hour written exam. Weekly assignments must be approved to sit the exam.</p>",
    },
  }),
  course({
    code: "00110",
    title_en: "Algorithms and Data Structures 2",
    ects: 5,
    department_code: "00",
    department_name: "Example Department of Computing",
    offered_periods: ["autumn"],
    slots: ["E3A"],
    point_lock_codes: ["00115"],
    prerequisites: [{ kind: "mandatory", any_of: ["00105"] }],
    stats: stats({
      avg: 7.4,
      pass: 91,
      students: 520,
      rating: 4.3,
      workload: 3.9,
      votes: 26,
      history: [term("2024-autumn", 250, 7.2, 10, 4.2, 12), term("2025-autumn", 270, 7.6, 8, 4.4, 14)],
    }),
  }),
  course({
    code: "00101",
    title_en: "Introduction to Programming",
    ects: 5,
    department_code: "00",
    department_name: "Example Department of Computing",
    offered_periods: ["autumn"],
    slots: ["E1A"],
    unlocks: [{ code: "00105", kind: "mandatory" }],
    stats: stats({
      avg: 7.9,
      pass: 93,
      students: 2100,
      rating: 3.8,
      workload: 3.1,
      votes: 640,
      history: [term("2024-autumn", 1050, 7.8, 8, 3.7, 300), term("2025-autumn", 1050, 8.0, 6, 3.9, 340)],
    }),
  }),
  course({
    // DTU lists two schedules by programme (Scheme A / Scheme B): attend one of them (#96).
    code: "00115",
    title_en: "Mathematics 1 (two schedules)",
    ects: 10,
    offered_periods: ["autumn"],
    point_lock_codes: ["00110"],
    slots: ["E1A", "E2A", "E3A", "E4A"],
    schedule_groups: [
      ["E1A", "E2A"],
      ["E3A", "E4A"],
    ],
  }),
  course({
    code: "00102",
    title_en: "Discrete Mathematics",
    ects: 5,
    offered_periods: ["autumn", "jan"],
    slots: ["E2B"],
    stats: stats({ avg: null, pass: null, students: null, rating: null, workload: null, votes: 0, history: [], hidden: true }),
  }),
  course({
    code: "00103",
    title_en: "Logic for Computer Science",
    ects: 5,
    levels: ["BSc", "MSc"],
    offered_periods: ["spring"],
    slots: ["F4B"],
    prerequisite_hints: [{ kind: "mandatory", text_untrusted: "An approved course in laboratory safety." }],
    text: {
      description_untrusted: "<p>Kurset giver en introduktion til formel logik og til, hvordan den bliver brugt.</p>", // Danish on DTU's English page
      objectives_untrusted: null,
      content_untrusted: `<p>${"The course goes through the parts of formal logic and how they are used. ".repeat(20)}</p>`,
      remarks_untrusted: null,
      highlighted_untrusted: null,
      scope_and_form_untrusted: null,
      exam_untrusted: null,
    },
  }),
  course({
    code: "00450",
    title_en: "Introduction to Machine Learning and Data Mining",
    ects: 5,
    levels: ["BSc", "MSc"],
    department_code: "00",
    department_name: "Example Department of Computing",
    offered_periods: ["autumn", "spring"],
    slots: ["E5A", "F5A"],
    previous_codes: ["00451"],
    stats: stats({
      avg: 7.1,
      pass: 88,
      students: 1300,
      rating: 3.9,
      workload: 3.8,
      votes: 9,
      history: [
        term("2023-autumn", 4, 11.5, 0, null, null, { inherited_from_code: "00451" }), // too few grades to show an average
        term("2024-autumn", 610, 7.0, 12, 3.8, 4, { inherited_from_code: "00451" }),
        term("2025-autumn", 690, 7.2, 11, 4.0, 5),
      ],
    }),
  }),
  course({
    code: "00456",
    title_en: "Deep Learning",
    ects: 5,
    levels: ["MSc"],
    offered_periods: ["autumn"],
    slots: ["E7"],
    exam_forms: ["Project report"],
  }),
  // Worst case (break-ui): long titles and names, one response, 3-week periods only, many chips,
  // a long unbreakable URL in scraped text, and a predecessor's terms.
  course({
    code: "00999",
    title_en:
      "Responsible Artificial Intelligence and Interactive Machine Learning for Sustainable Energy Systems Engineering",
    title_da: "Ansvarlig kunstig intelligens og interaktiv maskinlæring til bæredygtige energisystemer",
    ects: 2.5,
    levels: ["BSc", "MSc", "PhD"],
    languages: ["English"],
    offered_periods: ["jan", "jun", "jul", "aug"],
    slots: [],
    exam_forms: ["Oral exam", "Project report", "Written exam", "Assignments"],
    aids: "Only the aids listed on the course's DTU Learn page, plus one handwritten A4 sheet (both sides)",
    teachers: [
      { person_id: "t-aw", name: "Aleksandra Wiśniewska-Kowalczyk", role: "main", profile_url: null },
      { person_id: "t-jo", name: "Jo", role: "co", profile_url: null },
    ],
    prerequisites: [{ kind: "mandatory", any_of: ["00101", "00102", "00103", "00105", "00110", "00450"] }],
    prerequisite_hints: [
      {
        kind: "academic",
        text_untrusted:
          "See https://kurser.dtu.dk/course/2026-2027/00999/very-long-path-without-any-spaces-at-all-to-the-recommended-prerequisites-page",
      },
      // DTU prose split at commas: one hint per fragment, all of one kind.
      { kind: "recommended", text_untrusted: "Python programming" },
      { kind: "recommended", text_untrusted: "linear algebra" },
      { kind: "recommended", text_untrusted: "basic statistics" },
    ],
    unlocks: [{ code: "00456", kind: "recommended" }],
    stats: stats({
      avg: 10.4,
      pass: 100,
      students: 4,
      rating: 5,
      workload: 1,
      votes: 1,
      history: [term("2025-jan", 4, 10.4, 0, 5, 1, { inherited_from_code: "00998" })],
    }),
    text: {
      description_untrusted:
        "<p>https://www.example.org/a-very-long-unbroken-reference-url-that-a-teacher-pasted-into-the-course-description</p>",
      objectives_untrusted: null,
      content_untrusted: "<p>   </p>",
      remarks_untrusted: null,
      highlighted_untrusted: "<p>The course is not offered in January 2027.</p>",
      scope_and_form_untrusted: null,
      exam_untrusted: null,
    },
  }),
  course({
    code: "00100",
    title_en: "Old Programming Course",
    discontinued: true,
    replaced_by: ["00101"],
    offered_periods: [],
  }),
];

// Review extras (design review of #40): a pass/fail course, a long Danish compound title with 12
// teachers and 9 prerequisite groups, a brand-new course with no data, and 40 filler courses.
const NAMES = ["Astrid Bjerregaard", "Mads Nørgaard Holm", "Søren Kierkegaard-Østergaard", "Jo", "Aleksandra Wiśniewska-Kowalczyk", "Bo Li", "Ingeborg Æbelø", "Thomas Heine Nielsen", "Kirsten Lund", "Peter Sestoft", "Hanne Riis Nielson", "Flemming Nielson"];
COURSES.push(
  course({
    code: "00700",
    title_en: "Introduction to Seminar Writing",
    ects: 2.5,
    exam_forms: ["Assignments"],
    grading_scale: "Pass/Fail",
    offered_periods: ["autumn", "spring"],
    slots: ["E1A", "E1B"],
    stats: stats({
      avg: null,
      pass: 97,
      students: 220,
      rating: 3.2,
      workload: 2.4,
      votes: 60,
      passFail: true,
      history: [term("2025-autumn", 110, null, 3, 3.1, 30, { passFail: true }), term("2026-spring", 110, null, 3, 3.3, 30, { passFail: true })],
    }),
  }),
  course({
    code: "00701",
    title_en: "Kandidatprojekt i bæredygtig energiplanlægning og samfundsøkonomisk vurdering af vedvarende energisystemer",
    title_da: "Kandidatprojekt i bæredygtig energiplanlægning og samfundsøkonomisk vurdering af vedvarende energisystemer",
    ects: 30,
    levels: ["MSc"],
    languages: ["Danish"],
    offered_periods: ["autumn", "spring"],
    slots: [],
    exam_forms: ["Oral exam"],
    teachers: NAMES.map((name, i) => ({ person_id: `t${i}`, name, role: i < 2 ? "main" : "co", profile_url: null })),
    prerequisites: Array.from({ length: 9 }, (_, i) => ({
      kind: i % 3 === 0 ? "mandatory" : "recommended",
      any_of: i % 2 ? ["00101", "00102", "00103"] : ["00105"],
    })),
  }),
);
const FILLER = ["Probability Theory", "Signal Processing", "Operating Systems", "Computer Graphics", "Software Architecture"];
for (let i = 0; i < 40; i++) {
  COURSES.push(
    course({
      code: `009${String(10 + i).padStart(2, "0")}`,
      title_en: `${FILLER[i % 5]} ${1 + Math.floor(i / 5)}`,
      ects: [5, 7.5, 10][i % 3],
      offered_periods: [["autumn"], ["spring"], ["autumn", "spring"]][i % 3],
      slots: [["E1A"], ["F2B"], ["E3A", "E3B"]][i % 3],
      stats: stats({
        avg: 6 + (i % 5) * 0.5,
        pass: 80 + (i % 15),
        students: 100 + i * 7,
        rating: 3 + (i % 10) / 5,
        workload: 2.5 + (i % 8) / 5,
        votes: i % 7 === 0 ? 3 : 40 + i,
        history: [term("2025-autumn", 100 + i, 6.5, 10, 3.5, 30)],
      }),
    }),
  );
}

// The planner (e2e/plan.spec.ts): a 26-week course that runs autumn then spring (ADR-003).
COURSES.push(
  course({
    code: "00120",
    title_en: "Programming Project",
    ects: 10,
    offered_periods: ["autumn"],
    span_periods: 2,
    duration_weeks: 26,
    slots: ["E4A", "F4A"],
    point_lock_codes: ["00115"], // e2e/compare.spec.ts: two courses that give ECTS only once
  }),
);

// MSc programme progress (e2e/programme.spec.ts): the programme the mock has rules for, and two courses of its foundation block.
export const CSE = {
  code: "msc-computer-science-and-engineering",
  name: "Computer Science and Engineering",
  intake_from: "2024-autumn",
  source_url: "https://www.dtu.dk/english/education/graduate/msc-programmes/computer-science-and-engineering/curriculum",
};
COURSES.push(
  course({ code: "12100", title_en: "Quantitative Sustainability Assessment", levels: ["MSc"], offered_periods: ["autumn", "spring"], slots: [] }),
  course({ code: "38400", title_en: "Innovation in Engineering", levels: ["MSc"], offered_periods: ["autumn", "spring"], slots: [] }),
);

/**
 * A starter template (ADR-005) for get_shared_plan, stored for a 2026 autumn start. Its first autumn has a schedule
 * clash on purpose (00101 and the suggested 00700 share E1A), so a test can fix it.
 */
export const TEMPLATE = {
  template_id: "bsc-example-2026",
  title_untrusted: "Example BSc, first year",
  programme: "bsc-example",
  programme_name: "Example Engineering",
  start_term: "2026-autumn",
  items: [
    { item_id: "i1", code: "00101", start_term: "2026-autumn", span_periods: 1, suggested: false },
    { item_id: "i2", code: "00102", start_term: "2026-autumn", span_periods: 1, suggested: false },
    { item_id: "i3", code: "00700", start_term: "2026-autumn", span_periods: 1, suggested: true },
    { item_id: "i4", code: "00120", start_term: "2026-autumn", span_periods: 2, suggested: false },
    { item_id: "i5", code: "00105", start_term: "2027-spring", span_periods: 1, suggested: false },
    { item_id: "i6", code: "00999", start_term: "2027-jan", span_periods: 1, suggested: true },
  ],
};

export const DATASET: S["GetDatasetInfoOut"] = {
  release_id: 1,
  licence: "CC-BY-4.0",
  downloads: null,
  data_as_of: DATA_AS_OF,
  embedding_model: null,
  counts: { courses: COURSES.length, current_courses: COURSES.length - 1, offerings: COURSES.length, study_lines: 0, teachers: 2 },
  academic_years: ["2026-2027", "2025-2026", "2024-2025"],
  study_lines: [],
  programmes: [{ code: CSE.code, name: CSE.name, level: "MSc", intake_from: CSE.intake_from, source_url: CSE.source_url }],
  departments: [
    { code: "00", name: "Example Department of Computing" },
    { code: "01", name: "Example Department" },
  ],
  languages: ["Danish", "English"],
  levels: ["BSc", "MSc"],
  periods: ["autumn", "jan", "spring"],
  slots: ["E1A", "E1B", "E2B", "E3A", "E3B", "E5A", "E7", "F2A", "F2B", "F4B", "F5A"],
  exam_forms: ["Assignments", "Project report", "Written exam"],
  grading_scales: ["7-step scale"],
  campuses: ["Lyngby"],
  aids: ["All aids"],
  examiners: ["External examiner"],
  durations_weeks: [13],
  weekdays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
  sort_keys: ["relevance", "code", "title", "rating", "workload", "avg_grade", "ects", "fail_pct", "best_value"],
  // Thresholds mirror backend/dtuca/domain/metrics.py (tests/thresholds.test.mjs checks the web's own copies).
  metric_limits: [
    { metric: "avg_grade", low_max: 6.9, high_min: 9.3, usual: 8.3, decimals: 1, min_sample: 30 },
    { metric: "pass_pct", low_max: 85, high_min: 98, usual: 94, decimals: 0, min_sample: 30 },
    { metric: "rating", low_max: 3.5, high_min: 4.2, usual: 3.9, decimals: 1, min_sample: 30 },
    { metric: "workload", low_max: 3.1, high_min: 3.7, usual: 3.4, decimals: 1, min_sample: 30 },
  ],
  formulas: [
    { id: "grades.average", name_en: "Average grade", name_da: "Karaktergennemsnit", formula_en: "Add up the grades and divide by the number of students who got one. The grades are 12, 10, 7, 4, 02, 00 and −3. We show one decimal.\nΣ(grade × students) ÷ students with a grade", formula_da: "Læg karaktererne sammen, og del med antallet af studerende, der fik en. Karaktererne er 12, 10, 7, 4, 02, 00 og −3. Vi viser én decimal.\nΣ(karakter × studerende) ÷ studerende med en karakter", thresholds: [] },
    { id: "grades.rates", name_en: "Pass rate", name_da: "Beståelsesprocent", formula_en: "The share of all sign-ups that passed, with absent students counted too. A sign-up is one student in one exam term. Passed is 02 or better, or “passed”. The fail rate is made the same way from 00, −3 and “failed”.\nsign-ups that passed ÷ all sign-ups", formula_da: "Andelen af alle tilmeldte, der bestod, hvor fraværende også tæller med. En tilmeldt er én studerende i én eksamenstermin. Bestået er 02 eller bedre, eller “bestået”. Dumpeprocenten regnes på samme måde ud fra 00, −3 og “ikke bestået”.\ntilmeldte, der bestod ÷ alle tilmeldte", thresholds: [] },
    { id: "grades.pass_fail_only", name_en: "Pass or fail courses", name_da: "Kurser med bestået/ikke bestået", formula_en: "If at most 1 graded student in 10 got a grade on the 7-step scale, we call it a pass or fail course. It has no average.", formula_da: "Hvis højst 1 ud af 10 bedømte studerende fik en karakter på 7-trinsskalaen, kalder vi det et kursus med bestået/ikke bestået. Det har intet gennemsnit.", thresholds: [{ name: "PASS_FAIL_ONLY_RATIO", value: 10 }] },
    { id: "grades.pooling", name_en: "Whole course", name_da: "Hele kurset", formula_en: "We add up the students from all terms first, then calculate. We never take the average of averages.", formula_da: "Vi lægger de studerende fra alle terminer sammen først og regner bagefter. Vi tager aldrig gennemsnittet af gennemsnit.", thresholds: [] },
    { id: "levels.words", name_en: "Low and high", name_da: "Lav og høj", formula_en: "Low and Light are about the lowest quarter of the courses, High and Heavy are about the highest quarter. The rest is Normal. “Usual” is the course in the middle: half of the courses are above it and half are below.", formula_da: "Lav og Let er omkring den laveste fjerdedel af kurserne, Høj og Tung er omkring den højeste fjerdedel. Resten er Normal. “Normalt” er kurset i midten: halvdelen af kurserne ligger over det og halvdelen under.", thresholds: [] },
    { id: "hidden.hidden", name_en: "Hidden", name_da: "Skjult", formula_en: "DTU hides the grades when 3 students or fewer took the exam.", formula_da: "DTU skjuler karaktererne, når 3 studerende eller færre var til eksamen.", thresholds: [{ name: "HIDDEN_MAX_STUDENTS", value: 3 }] },
    { id: "hidden.few", name_en: "Too few to say", name_da: "For få til at sige noget", formula_en: "With fewer than 5 grades or answers we show how many there are, but no average and no shares.", formula_da: "Med færre end 5 karakterer eller svar viser vi, hvor mange der er, men intet gennemsnit og ingen andele.", thresholds: [{ name: "MIN_SHARE_N", value: 5 }] },
    { id: "hidden.small_sample", name_en: "Small sample", name_da: "Lille stikprøve", formula_en: "With fewer than 30 grades or answers we show the number with this label instead of the word.", formula_da: "Med færre end 30 karakterer eller svar viser vi tallet med denne tekst i stedet for ordet.", thresholds: [{ name: "SMALL_SAMPLE", value: 30 }] },
    { id: "hidden.no_data", name_en: "No data yet", name_da: "Ingen data endnu", formula_en: "DTU has not published it. We leave it out of averages and put the course last when you sort.", formula_da: "DTU har ikke offentliggjort det. Vi tager det ikke med i gennemsnit, og kurset kommer sidst, når du sorterer.", thresholds: [] },
    { id: "evaluations.rating", name_en: "Rating", name_da: "Vurdering", formula_en: "The average of the answers about learning, motivation and feedback together. Workload is not part of it.\nΣ(answer × number of answers) ÷ all answers", formula_da: "Gennemsnittet af svarene om læring, motivation og feedback tilsammen. Arbejdsbyrde er ikke med.\nΣ(svar × antal svar) ÷ alle svar", thresholds: [] },
    { id: "evaluations.pooling", name_en: "All terms", name_da: "Alle terminer", formula_en: "We add up the answers from all terms, so a term with more answers counts more.", formula_da: "Vi lægger svarene fra alle terminer sammen, så en termin med flere svar tæller mere.", thresholds: [] },
    { id: "workload.average", name_en: "Average workload", name_da: "Gennemsnitlig arbejdsbyrde", formula_en: "The average answer to “the time I spent on the course was…”. 1 is much less than its ECTS points suggest, 3 is as expected and 5 is much more.\nΣ(answer × number of answers) ÷ all answers", formula_da: "Det gennemsnitlige svar på “den tid, jeg brugte på kurset, var…”. 1 er meget mindre, end ECTS-pointene lægger op til, 3 er som forventet, og 5 er meget mere.\nΣ(svar × antal svar) ÷ alle svar", thresholds: [] },
    { id: "workload.overworked", name_en: "More time than expected", name_da: "Mere tid end forventet", formula_en: "The share of students who answered 4 or 5. Shown when there are at least 10 answers.\nanswers 4 and 5 ÷ all answers about workload", formula_da: "Andelen af studerende, der svarede 4 eller 5. Vises, når der er mindst 10 svar.\nsvarene 4 og 5 ÷ alle svar om arbejdsbyrde", thresholds: [{ name: "FEW_RESPONSES", value: 10 }] },
    { id: "students.per_term", name_en: "Average per term", name_da: "Gennemsnit pr. termin", formula_en: "The number of students in the real terms, divided by how many real terms there were.\nstudents in real terms ÷ number of real terms", formula_da: "Antallet af studerende i de rigtige terminer delt med, hvor mange rigtige terminer der var.\nstuderende i rigtige terminer ÷ antal rigtige terminer", thresholds: [] },
    { id: "students.real_run", name_en: "What counts as a real term", name_da: "Hvad der tæller som en rigtig termin", formula_en: "The term with the most students always counts. Another term counts when it has more students than this limit.\naverage students per term × (0.05 + average share who did not pass) × 1.5", formula_da: "Terminen med flest studerende tæller altid. En anden termin tæller, når den har flere studerende end denne grænse.\ngennemsnitligt antal studerende pr. termin × (0,05 + gennemsnitlig andel, der ikke bestod) × 1,5", thresholds: [{ name: "REAL_RUN_BASE", value: 0.05 }, { name: "REAL_RUN_FACTOR", value: 1.5 }] },
    { id: "best_value.score", name_en: "Score", name_da: "Score", formula_en: "We measure how far each number is from the average course, in standard deviations. Courses with fewer than 10 answers get no score and come last.\ndistance of the rating − distance of the workload", formula_da: "Vi måler, hvor langt hvert tal er fra det gennemsnitlige kursus, i standardafvigelser. Kurser med færre end 10 svar får ingen score og kommer sidst.\nvurderingens afstand − arbejdsbyrdens afstand", thresholds: [{ name: "MIN_VOTES_BEST_VALUE", value: 10 }] },
  ],
  next_steps: [],
};

export const TOOLS = [
  { name: "search_courses", description: "Search and filter the DTU course catalogue.\n\nMore detail." },
  { name: "get_courses", description: "Batch lookup of DTU courses by code." },
  { name: "get_dataset_info", description: "Describe the loaded DTU catalogue." },
].map((f) => ({ type: "function", function: { ...f, parameters: {}, strict: true } }));
