// Fixture data for the mock API (e2e/mock-api.ts). Typed against the generated OpenAPI schema, so
// `pnpm typecheck` fails when the API contract changes under the fixtures.
// Fictional courses: every code starts with 00 (DTU uses none), so invented numbers are never
// attached to a real course (docs/design/README.md, "Sample data is fictional").
import type { components } from "../lib/api/schema";

type S = components["schemas"];

export const DATA_AS_OF: S["DataAsOf"] = { info: "2026-11-20", grades: "2026-09-01", evals: "2026-07-15" };

const metric = (average: number | null, votes: number, share: number | null = null): S["EvalMetric"] => ({
  average,
  votes: average === null ? 0 : votes,
  share_4_5_pct: share,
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
}): S["CourseStatsOut"] {
  const state: S["GradeState"] = o.hidden ? "hidden" : o.avg === null && o.pass === null ? "no_data" : "ok";
  return {
    grade: {
      state,
      students: o.students,
      avg_grade: o.avg,
      pass_fail_only: false,
      pass_pct: o.pass,
      fail_pct: o.pass === null ? null : 100 - o.pass,
      absent_pct: o.pass === null ? null : 6,
    },
    evaluations: {
      learning: metric(o.rating === null ? null : Math.min(5, o.rating + 0.2), o.votes, 78),
      motivation: metric(o.rating === null ? null : o.rating - 0.1, o.votes, 64),
      feedback: metric(o.rating === null ? null : o.rating - 0.6, o.votes, 41),
      workload: metric(o.workload, o.votes),
      rating: metric(o.rating, o.votes, 71),
      overworked_pct: o.workload === null ? null : Math.max(0, Math.round((o.workload - 2.5) * 20)),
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
  extra: Partial<S["TermHistory"]> = {},
): S["TermHistory"] => ({
  term: t,
  grade_state: students === null ? "no_data" : "ok",
  students,
  avg_grade: avg,
  pass_pct: fail === null ? null : 100 - fail,
  fail_pct: fail,
  rating,
  workload: rating === null ? null : 3.4,
  votes,
  inherited_from_code: null,
  ...extra,
});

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
        term("2023-aug", 41, 3.1, 39, null, null),
        term("2024-spring", 431, 6.9, 15, 4.0, 205),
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

export const DATASET: S["GetDatasetInfoOut"] = {
  release_id: 1,
  data_as_of: DATA_AS_OF,
  counts: { courses: COURSES.length, current_courses: COURSES.length - 1, offerings: COURSES.length, study_lines: 0, teachers: 2 },
  academic_years: ["2026-2027", "2025-2026", "2024-2025"],
  study_lines: [],
  departments: [
    { code: "00", name: "Example Department of Computing" },
    { code: "01", name: "Example Department" },
  ],
  languages: ["Danish", "English"],
  levels: ["BSc", "MSc"],
  periods: ["autumn", "jan", "spring"],
  slots: ["E1A", "E2B", "E3A", "E5A", "E7", "F2A", "F2B", "F4B", "F5A"],
  exam_forms: ["Assignments", "Project report", "Written exam"],
  grading_scales: ["7-step scale"],
  campuses: ["Lyngby"],
  aids: [],
  examiners: [],
  durations_weeks: [13],
  weekdays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
  sort_keys: ["relevance", "code", "title", "rating", "workload", "avg_grade", "ects", "fail_pct", "best_value"],
  next_steps: [],
};

export const TOOLS = [
  { name: "search_courses", description: "Search and filter the DTU course catalogue.\n\nMore detail." },
  { name: "get_courses", description: "Batch lookup of DTU courses by code." },
  { name: "get_dataset_info", description: "Describe the loaded DTU catalogue." },
].map((f) => ({ type: "function", function: { ...f, parameters: {}, strict: true } }));
