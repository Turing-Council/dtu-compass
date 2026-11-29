// Tiny stand-in for the FastAPI service, serving e2e/fixtures.ts (no backend, no dependencies).
// Run: `node e2e/mock-api.ts [port]` (Node strips the types). Implements just enough of
// search_courses / get_courses / get_dataset_info / recommend_courses / parse_study_planner_text / GET /v1/tools
// for the smoke test and screenshots.
// `MOCK_UNAVAILABLE=1` answers every tool call with 503, like an API that is still loading its catalogue.
// `MOCK_GENERIC_404=1` answers every API call with a routing 404 (`{"code":"not_found"}`), like a misconfigured API_URL.
// `GET /__calls` returns every API request seen so far and clears the log (`?keep` leaves it), for tests that count calls.
import { createServer } from "node:http";
import type { components } from "../lib/api/schema";
import { COURSES, DATA_AS_OF, DATASET, TOOLS } from "./fixtures.ts";

type S = components["schemas"];
const port = Number(process.argv[2] ?? 8100);
const DAYS: Record<string, number> = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4 };
const SLOT_DAY: Record<string, number> = { "1A": 0, "1B": 3, "2A": 0, "2B": 3, "3A": 1, "3B": 4, "4A": 1, "4B": 4, "5A": 2, "5B": 2, "7": 1 };

function hit(c: S["CourseOut"]): S["CourseHit"] {
  const s = c.stats!;
  return {
    code: c.code,
    academic_year: c.academic_year,
    title_en: c.title_en,
    title_da: c.title_da,
    ects: c.ects,
    level: c.levels,
    language: c.languages,
    campus: c.campus,
    department_code: c.department_code,
    offered_periods: c.offered_periods,
    slots: c.slots,
    exam_form: c.exam_forms,
    grading_scale: c.grading_scale,
    discontinued: c.discontinued,
    grade_state: s.grade.state,
    avg_grade: s.grade.avg_grade,
    pass_pct: s.grade.pass_pct,
    fail_pct: s.grade.fail_pct,
    rating: s.evaluations.rating.average,
    workload: s.evaluations.workload.average,
    learning: s.evaluations.learning.average,
    motivation: s.evaluations.motivation.average,
    feedback: s.evaluations.feedback.average,
    votes: s.votes,
    students_per_term: s.students_per_term,
    best_value: null,
  };
}

const FACETS: [string, (h: S["CourseHit"]) => string[]][] = [
  ["levels", (h) => h.level],
  ["languages", (h) => h.language],
  ["periods", (h) => h.offered_periods],
  ["departments", (h) => (h.department_code ? [h.department_code] : [])],
  ["exam_forms", (h) => h.exam_form],
  ["grading_scales", (h) => (h.grading_scale ? [h.grading_scale] : [])],
  ["slots", (h) => h.slots],
];

function search(p: URLSearchParams): S["SearchCoursesOut"] {
  const q = (p.get("query") ?? "").toLowerCase();
  const teacher = p.get("teacher_id");
  let items = COURSES.filter((c) => !c.discontinued || p.get("include_discontinued") === "true")
    .filter((c) => !teacher || c.teachers?.some((t) => t.person_id === teacher))
    .filter((c) => !q || c.code.toLowerCase().startsWith(q) || (c.title_en ?? "").toLowerCase().includes(q))
    .map(hit);
  const facetFilter = (list: S["CourseHit"][], skip?: string) =>
    list.filter((h) => FACETS.every(([key, get]) => key === skip || !p.getAll(key).length || get(h).some((v) => p.getAll(key).includes(v))));
  const min = p.get("ects_min"), max = p.get("ects_max");
  items = items.filter((h) => (min === null || (h.ects ?? 0) >= Number(min)) && (max === null || (h.ects ?? 0) <= Number(max)));
  items = items.filter((h) => !h.slots.some((s) => p.getAll("exclude_days").some((d) => SLOT_DAY[s.slice(1)] === DAYS[d])));
  const facet_counts = Object.fromEntries(
    FACETS.map(([key, get]) => [key, facetFilter(items, key).reduce<Record<string, number>>((acc, h) => {
      for (const v of get(h)) acc[v] = (acc[v] ?? 0) + 1;
      return acc;
    }, {})]),
  );
  items = facetFilter(items);
  const sort = p.get("sort") ?? "relevance";
  if (sort === "random") {
    let seed = Number(p.get("seed") ?? 0) || 1;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    items = items.map((h) => [rand(), h] as const).sort((a, b) => a[0] - b[0]).map(([, h]) => h);
  } else if (sort !== "relevance") {
    const key = sort as keyof S["CourseHit"];
    items.sort((a, b) => (a[key] == null ? 1 : b[key] == null ? -1 : String(a[key]).localeCompare(String(b[key]), "en", { numeric: true })));
    if (p.get("order") === "desc") items.reverse();
  }
  const limit = Math.min(50, Number(p.get("limit") ?? 20));
  const start = Number(p.get("cursor") ?? 0);
  return {
    release_id: 1,
    data_as_of: DATA_AS_OF,
    total: items.length,
    items: items.slice(start, start + limit),
    next_cursor: start + limit < items.length ? String(start + limit) : null,
    semantic: false,
    facet_counts: p.getAll("include").includes("facet_counts") ? facet_counts : null,
    next_steps: [],
  };
}

function getCourses(p: URLSearchParams): [number, unknown] {
  const year = p.get("academic_year");
  const courses: S["CourseOut"][] = [];
  const not_found: S["NotFound"][] = [];
  for (const raw of p.getAll("codes")) {
    const code = raw.toUpperCase();
    const c = COURSES.find((x) => x.code === code);
    if (c && (!year || c.available_years?.includes(year))) courses.push(year ? { ...c, academic_year: year } : c);
    else if (c) not_found.push({ code, reason: "not_offered_in_year", suggestions: [], available_years: c.available_years ?? [] });
    else {
      const suggestions = COURSES.filter((x) => x.code.slice(0, 3) === code.slice(0, 3)).map((x) => ({ code: x.code, title_en: x.title_en }));
      not_found.push({ code, reason: "unknown_code", suggestions: suggestions.slice(0, 5), available_years: [] });
    }
  }
  if (courses.length === 0) {
    return [404, { code: "course_not_found", message: "No requested course exists.", fix: "Check the codes.", not_found }];
  }
  return [200, { release_id: 1, data_as_of: DATA_AS_OF, courses, not_found, next_steps: [] } satisfies S["GetCoursesOut"]];
}

/**
 * recommend_courses with made-up but deterministic scores: a course is closer to a basket course the nearer its
 * code, and the interests text scores by title length (weakly when it contains "qwerty"). Like the real tool, basket
 * courses are never "unlocked". A basket with 00701 answers 503 `embeddings_unavailable`,
 * like a release without embeddings.
 */
function recommend(b: S["RecommendCoursesIn"]): [number, unknown] {
  const basket = (b.basket_codes ?? []).map((c) => c.toUpperCase());
  if (basket.includes("00701")) {
    return [503, { code: "embeddings_unavailable", message: "This release has no embeddings.", fix: "Use search_courses." }];
  }
  const text = b.interests_text?.trim();
  if (!basket.length && !text) return [422, { code: "invalid_input", message: "Give basket_codes or interests_text.", fix: "Add one." }];
  const known = basket.filter((code) => COURSES.some((c) => c.code === code && !c.discontinued));
  const f: Partial<S["CourseFilter"]> = b.filter ?? {};
  const pool = COURSES.filter((c) => !c.discontinued && !known.includes(c.code))
    .filter((c) => !f.levels?.length || c.levels.some((l) => f.levels!.includes(l)))
    .filter((c) => !f.languages?.length || c.languages.some((l) => f.languages!.includes(l)));
  const inputs = [...known.map((code) => ({ source: "course" as const, code })), ...(text ? [{ source: "text" as const, code: null }] : [])];
  const weight = (i: (typeof inputs)[number]) => (i.code === null ? 0.5 : (text ? 0.5 : 1) / Math.max(known.length, 1));
  const items = pool
    .map((c) => {
      const breakdown = inputs
        .map((i) => {
          const similarity = i.code === null ? (text!.includes("qwerty") ? 0.7 : 0.8) + ((c.title_en ?? "").length % 10) / 100 : 0.8 + 0.15 / (1 + Math.abs(Number(i.code) - Number(c.code)) / 50);
          return { ...i, similarity, contribution: similarity * weight(i) };
        })
        .sort((x, y) => y.contribution - x.contribution);
      return { ...hit(c), score: breakdown.reduce((s, x) => s + x.contribution, 0), breakdown };
    })
    .sort((x, y) => y.score - x.score || x.code.localeCompare(y.code));
  const limit = Math.min(50, b.limit ?? 20);
  const start = Number(b.cursor ?? 0);
  const unlocked = COURSES.filter((c) => !known.includes(c.code) && c.prerequisites?.some((g) => g.any_of.some((code) => known.includes(code)))).map((c) => ({
    code: c.code,
    title_en: c.title_en,
    via: [...new Set(c.prerequisites!.flatMap((g) => g.any_of).filter((code) => known.includes(code)))].sort(),
    mandatory_met: c.prerequisites!.filter((g) => g.kind === "mandatory").every((g) => g.any_of.some((code) => known.includes(code))),
  }));
  return [
    200,
    {
      release_id: 1,
      data_as_of: DATA_AS_OF,
      total: items.length,
      items: items.slice(start, start + limit),
      next_cursor: start + limit < items.length ? String(start + limit) : null,
      basket_used: known,
      basket_ignored: basket.filter((c) => !known.includes(c)).map((code) => ({ code, reason: "unknown_code" as const })),
      text_weight: text ? (known.length ? 0.5 : 1) : 0,
      prereqs_unlocked: { count: unlocked.length, courses: unlocked.sort((x, y) => Number(y.mandatory_met) - Number(x.mandatory_met)) },
      next_steps: [],
    } satisfies S["RecommendCoursesOut"],
  ];
}

/** parse_study_planner_text: every 5-character course code (digits, or letters and digits) in the text. */
function parse(text: string): S["ParseStudyPlannerTextOut"] {
  const codes = [...new Set(text.toUpperCase().match(/\b(?:\d{5}|[A-Z]{2}\d{3})\b/g) ?? [])];
  return { items: codes.map((code) => ({ code, term: null, status: "passed", grade: null })), unrecognised_lines_untrusted: [], next_steps: [] };
}

const calls: string[] = [];

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/__calls") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(url.searchParams.has("keep") ? calls : calls.splice(0)));
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  calls.push(url.pathname + url.search + (body ? ` ${body}` : ""));
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === "/v1/tools") return send(200, TOOLS);
  if (process.env.MOCK_GENERIC_404 && url.pathname.startsWith("/api/")) {
    // A wrong API_URL prefix or an API version mismatch: a routing 404, not "course_not_found". Codes starting
    // with TEXT get a plain-text 404 (not JSON) instead.
    if (url.searchParams.get("codes")?.startsWith("TEXT")) {
      res.writeHead(404, { "content-type": "text/plain" });
      return res.end("Not Found");
    }
    return send(404, { code: "not_found", message: "Not Found", fix: "See /openapi.json." });
  }
  if (process.env.MOCK_UNAVAILABLE && url.pathname.startsWith("/api/")) {
    return send(503, { code: "catalogue_loading", message: "The catalogue is loading.", fix: "Retry in a few seconds." });
  }
  if (url.pathname === "/api/v1/get_dataset_info") {
    // Formulas are opt-in (include=formulas), like the real tool.
    return send(200, url.searchParams.getAll("include").includes("formulas") ? DATASET : { ...DATASET, formulas: [] });
  }
  if (url.pathname === "/api/v1/search_courses") return send(200, search(url.searchParams));
  if (url.pathname === "/api/v1/get_courses") return send(...getCourses(url.searchParams));
  if (url.pathname === "/api/v1/recommend_courses") return send(...recommend(JSON.parse(body || "{}")));
  if (url.pathname === "/api/v1/parse_study_planner_text") return send(200, parse(JSON.parse(body || "{}").text ?? ""));
  send(404, { code: "not_found", message: "Not Found", fix: "See /openapi.json." });
}).listen(port, () => console.log(`mock api on http://localhost:${port}`));
