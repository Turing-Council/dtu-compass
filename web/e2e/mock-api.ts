// Tiny stand-in for the FastAPI service, serving e2e/fixtures.ts (no backend, no dependencies).
// Run: `node e2e/mock-api.ts [port]` (Node strips the types). Implements just enough of
// search_courses / get_courses / get_dataset_info / recommend_courses / parse_study_planner_text / GET /v1/tools
// and the planner's validate_plan / make_plan_link / list_templates / get_shared_plan, for the e2e tests and screenshots.
// `MOCK_UNAVAILABLE=1` answers every tool call with 503, like an API that is still loading its catalogue.
// `MOCK_GENERIC_404=1` answers every API call with a routing 404 (`{"code":"not_found"}`), like a misconfigured API_URL.
// `POST /api/v1/report_data_issue` accepts a report for a known course; a note containing `[mock:429]` answers like the
// real per-IP limit (429 rate_limited with retry_after_seconds), `[mock:503]` like an API that is down.
// `POST /__thresholds` {"MIN_SHARE_N": 2000, ...} changes the published thresholds and starts a new release id, like a
// release that changed backend/dtuca/domain/metrics.py (an empty body restores the fixture's values).
// `/api/auth/me` and `POST /api/auth/logout` answer like the api with web sign-in and the assistant on (cookie
// `dtuca_session=mock`, or `assistant` below).
// Signed in that way, `list_approvals` has a request to delete a plan and an old one to publish it (`decide_approval` answers without changing them, and refuses to publish), and
// `create_plan` / `edit_plan` accept a local plan's import; `get_me` lists one account plan, which `get_plan` shows as
// last changed by a connected agent with an open request (and says `agent_connected: true` with cookie `mock_agent=1`); `list_personal_tokens` has one token and `create_personal_token` answers with a fake one (/account); `delete_plan` answers "deleted" (nothing changes); signed out they answer 401 like the api.
// `POST /api/assistant/{id}/messages` (cookie `dtuca_session=assistant`, its own signed-in student so parallel specs
// never see its changes): a message containing `[mock:429]` is over the daily quota; any
// other streams a scripted turn: edit_plan on the account plan (which `get_plan` then shows as a new version made by
// the assistant), then an answer with a course link and an injected external link. `restore_plan_version` adds one.
// `GET /__calls` returns every API request seen so far and clears the log (`?keep` leaves it), for tests that count calls.
import { createServer } from "node:http";
import { deflateSync, inflateSync } from "node:zlib";
import type { components } from "../lib/api/schema";
import { addTerms, ordinal, period, semesterOf, spanTerms } from "../lib/plan.ts";
import { intakeOf } from "../lib/programme.ts";
import { type GradeCounts, sumGrades } from "../lib/grades.ts";
import { COURSES, CSE, DATA_AS_OF, DATASET, TEMPLATE, TOOLS } from "./fixtures.ts";

type S = components["schemas"];
const APPROVAL: S["ApprovalOut"] = {
  approval_id: "00000000-0000-4000-8000-0000000000a1",
  plan_id: "00000000-0000-4000-8000-0000000000b1",
  plan_title_untrusted: "<b>Plan B</b> with more robotics",
  action: "delete",
  requested_untrusted: ["delete"],
  requested_by: "mcp",
  client_id_untrusted: "oauth:claude-ai",
  created_at: "2026-12-01T10:00:00Z",
  expires_at: "2026-12-02T10:00:00Z",
};
// From when plans could be public: the server refuses to do it and says why.
const OLD_SHARE: S["ApprovalOut"] = { ...APPROVAL, approval_id: "00000000-0000-4000-8000-0000000000a2", plan_title_untrusted: "Thesis track", action: "publish", requested_untrusted: ["visibility=public"], requested_by: "assistant", client_id_untrusted: null };
const ACCOUNT_PLAN = {
  plan_id: "00000000-0000-4000-8000-0000000000c1",
  version: 1,
  title_untrusted: "Thesis track",
  programme_untrusted: null,
  start_term: "2027-autumn",
  ects_target: 30,
  items: [{ item_id: "i1", code: "00105", start_term: "2027-autumn", span_periods: 1, status: "passed", grade: 10, suggested: false }],
  ects_by_term: [{ term: "2027-autumn", ects: 7.5, passed_ects: 7.5 }],
  requirements: null,
  pending_approvals: [{ approval_id: APPROVAL.approval_id, action: "delete", requested: ["delete"], expires_at: APPROVAL.expires_at, approve_url: `/approvals/${APPROVAL.approval_id}` }],
  history: [{ version: 1, created_at: APPROVAL.created_at, actor_kind: "mcp", client_id: "oauth:claude-ai", message_untrusted: null, item_count: 1 }],
};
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
    schedule_groups: c.schedule_groups,
    exam_form: c.exam_forms,
    grading_scale: c.grading_scale,
    discontinued: c.discontinued,
    grade_state: s.grade.state,
    grade_students: s.grade.students,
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
    fits_terms: null,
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
  ["within_codes", (h) => [h.code]],
  ["aids", (h) => [COURSES.find((c) => c.code === h.code)?.aids ?? ""]],
  ["examiners", (h) => [COURSES.find((c) => c.code === h.code)?.examiner ?? ""]],
  ["campuses", (h) => (h.campus ? [h.campus].flat() : [])],
  ["durations", (h) => [String(COURSES.find((c) => c.code === h.code)?.duration_weeks ?? "")]],
];

/** `include: ["grade_counts"]`: students per grade over all terms, only for courses with grades. */
const withGrades = <T extends { code: string }>(list: T[], include: readonly string[] | null | undefined): T[] =>
  include?.includes("grade_counts") ? list.map((h) => ({ ...h, grade_counts: sumGrades((COURSES.find((c) => c.code === h.code)?.stats?.history ?? []).map((t) => t.grade_counts as GradeCounts | null)) })) : list;

function search(p: URLSearchParams): S["SearchCoursesOut"] {
  const q = (p.get("query") ?? "").toLowerCase();
  const teacher = p.get("teacher_id");
  let items = COURSES.filter((c) => !c.discontinued || p.get("include_discontinued") === "true")
    .filter((c) => !p.has("within_codes") || p.getAll("within_codes").includes(c.code))
    .filter((c) => !teacher || c.teachers?.some((t) => t.person_id === teacher))
    .filter((c) => !q || c.code.toLowerCase().startsWith(q) || (c.title_en ?? "").toLowerCase().includes(q))
    .map(hit);
  const facetFilter = (list: S["CourseHit"][], skip?: string) =>
    list.filter((h) => FACETS.every(([key, get]) => key === skip || !p.getAll(key).length || get(h).some((v) => p.getAll(key).includes(v))));
  const within = p.getAll("within_codes");
  if (within.length) items = items.filter((h) => within.includes(h.code));
  for (const [key, field, sign] of [["avg_grade_min", "avg_grade", 1], ["avg_grade_max", "avg_grade", -1], ["pass_pct_min", "pass_pct", 1]] as const)
    if (p.has(key)) items = items.filter((h) => h[field] != null && sign * (h[field]! - Number(p.get(key))) >= 0);
  const min = p.get("ects_min"), max = p.get("ects_max");
  items = items.filter((h) => (min === null || (h.ects ?? 0) >= Number(min)) && (max === null || (h.ects ?? 0) <= Number(max)));
  items = items.filter((h) => !h.slots.some((s) => p.getAll("exclude_days").some((d) => SLOT_DAY[s.slice(1)] === DAYS[d])));
  // As the API: a course goes when one of its slots is left out ("Day and time" sends every time that was not chosen).
  items = items.filter((h) => !h.slots.some((x) => p.getAll("exclude_slots").includes(x)));
  // Explore (I-4): rating / workload / votes bounds, best_value (rating − workload, as a stand-in for the z-scores) and
  // `reasons` for what was asked; study_lines keeps everything (the fixtures have no study-line tags) and says so.
  const ratingMin = p.get("rating_min"), workloadMax = p.get("workload_max"), minVotes = p.get("min_votes");
  items = items
    .filter((h) => (ratingMin === null || (h.rating ?? 0) >= Number(ratingMin)) && (workloadMax === null || (h.workload != null && h.workload <= Number(workloadMax))))
    .filter((h) => minVotes === null || (h.votes ?? 0) >= Number(minVotes))
    .map((h) => {
      const reasons: S["Reason"][] = [];
      const lines = p.getAll("study_lines");
      if (lines.length) reasons.push({ kind: "study_line", study_lines: lines });
      const best = p.get("sort") === "best_value";
      if ((best || ratingMin !== null) && h.rating != null) reasons.push({ kind: "well_rated", value: h.rating, votes: h.votes });
      if ((best || workloadMax !== null) && h.workload != null) reasons.push({ kind: "light_workload", value: h.workload, votes: h.votes });
      return { ...h, best_value: h.rating != null && h.workload != null ? h.rating - h.workload : null, reasons };
    });
  if (p.get("sort") === "best_value") p.set("order", p.get("order") ?? "desc");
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
    // Courses with no data for the sort field come last in either order, as in the API.
    const dir = p.get("order") === "desc" ? -1 : 1;
    items.sort((a, b) => (a[key] == null ? (b[key] == null ? 0 : 1) : b[key] == null ? -1 : dir * (typeof a[key] === "number" ? (a[key] as number) - (b[key] as number) : String(a[key]).localeCompare(String(b[key]), "en", { numeric: true }))));
  }
  const limit = Math.min(50, Number(p.get("limit") ?? 20));
  const start = Number(p.get("cursor") ?? 0);
  return {
    release_id: 1,
    data_as_of: DATA_AS_OF,
    total: items.length,
    items: withGrades(items.slice(start, start + limit), p.getAll("include")),
    next_cursor: start + limit < items.length ? String(start + limit) : null,
    semantic: false,
    facet_counts: p.getAll("include").includes("facet_counts") ? facet_counts : null,
    next_steps: [],
  };
}

/** search_courses as POST (with a plan): the GET filters, plus fits_terms / prereqs_met against `plan_json` with their reasons. */
function searchPost(b: S["SearchCoursesIn"]): [number, unknown] {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...(b.filter ?? {}), query: b.query, sort: b.sort, order: b.order, limit: b.limit, cursor: b.cursor })) {
    if (v == null || k === "fits_terms" || k === "prereqs_met" || typeof v === "boolean") continue;
    for (const x of Array.isArray(v) ? v : [v]) p.append(k, String(x));
  }
  const f: Partial<S["CourseFilter"]> = b.filter ?? {};
  const fitTerms = f.fits_terms ?? [];
  const plan = b.plan_json ? normalise(b.plan_json) : null;
  if ((fitTerms.length || f.prereqs_met) && !plan) return [422, { code: "plan_required", message: "fits_terms and prereqs_met need a plan.", fix: "Add plan_json." }];
  const out = search(p);
  if (!plan || !fitTerms.length) return [200, out];
  const items = out.items
    .map((h) => ({ h, terms: fitTerms.filter((t) => fitsAt(plan, info(h.code)!, t, !!f.prereqs_met)) }))
    .filter((x) => x.terms.length)
    .map(({ h, terms }) => ({ ...h, fits_terms: terms, reasons: [{ kind: "fits_terms" as const, terms }, ...(f.prereqs_met ? [{ kind: "prereqs_met" as const }] : []), ...(h.reasons ?? [])] }));
  return [200, { ...out, items, total: items.length, next_cursor: null }];
}

/** parse_search_intent: a few of the keyword rules of backend/dtuca/domain/intent.py, enough for the e2e tests. */
function intent(text: string): S["ParseSearchIntentOut"] {
  const chips: S["IntentChip"][] = [];
  const unmatched: string[] = [];
  let rest = text;
  const rules: [RegExp, string, string | number][] = [
    [/\bnot too heavy\b/i, "workload_max", 3],
    [/\bhighly rated\b/i, "rating_min", 4],
    [/\bautumn\b/i, "periods", "autumn"],
    [/\bspring\b/i, "periods", "spring"],
    [/\bjanuary\b/i, "periods", "jan"],
    [/\bin english\b/i, "languages", "English"],
    [/\bin danish\b/i, "languages", "Danish"], // none of the courses here in January
    [/\bavoid fridays?\b/i, "exclude_days", "fri"],
  ];
  for (const [re, field, value] of rules) {
    const m = re.exec(rest);
    if (m) {
      chips.push({ field, value, text_untrusted: m[0] });
      rest = rest.replace(re, " ");
    }
  }
  const fits = /\bfits? my \w+day\b/i.exec(rest);
  if (fits) {
    unmatched.push(fits[0]);
    rest = rest.replace(fits[0], " ");
  }
  const words = rest.split(/[\s,]+/).filter((w) => w && !["something", "with", "a", "course", "and"].includes(w.toLowerCase()));
  const filter = Object.fromEntries(chips.map((c) => [c.field, typeof c.value === "number" ? c.value : [c.value]]));
  return { query_untrusted: words.join(" ") || null, mode: words.length ? "semantic" : null, filter: { include_discontinued: false, prereqs_met: false, ...filter }, chips, needs_plan: !!fits, unmatched_untrusted: unmatched, next_steps: [] };
}

const RUNS: Record<string, [en: string, da: string]> = { autumn: ["autumn", "om efteråret"], jan: ["January", "i januar"], spring: ["spring", "om foråret"], jun: ["June", "i juni"], jul: ["July", "i juli"], aug: ["August", "i august"] };
const list = (words: string[], and: string) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} ${and} ${words.at(-1)}` : words[0]);

/** `include=in_short`: what is true for these courses about grades and when they run, or their workload when they all run at the same time. The server's (domain/compare.py) reads pass rate too. */
function inShort(courses: S["CourseOut"][]): S["InShortOut"] | undefined {
  if (courses.length < 2 || courses.length > 4) return undefined;
  const said: [en: string, da: string][] = [];
  const named: S["InShortOut"]["named"] = [];
  const grades = courses.flatMap(({ code, stats }) => ((stats?.grade.students ?? 0) >= 30 && stats?.grade.avg_grade != null ? [{ code, avg: stats.grade.avg_grade }] : []));
  const best = Math.max(...grades.map((g) => g.avg));
  const top = grades.filter((g) => Number((best - g.avg).toFixed(1)) < 0.5).map((g) => g.code);
  if (grades.length === courses.length && top.length < courses.length) named.push("avg_grade");
  if (grades.length === courses.length)
    said.push(top.length === courses.length ? ["The grades are about the same.", "Karaktererne er nogenlunde ens."] : [`${list(top, "and")} ${top.length > 1 ? "have" : "has"} the highest grades.`, `${list(top, "og")} har de højeste karakterer.`]);
  const runs = Map.groupBy(courses.filter((c) => c.offered_periods.length), (c) => c.offered_periods.join());
  if (runs.size > 1) {
    const parts = [...runs].map(([when, cs], n) => {
      const codes = cs.map((c) => c.code);
      const words = when.split(",").map((w) => RUNS[w]);
      return [`${list(codes, "and")} ${n ? "" : codes.length > 1 ? "run " : "runs "}in ${list(words.map((w) => w[0]), "and")}`, `${list(codes, "og")} ${n ? "" : "kører "}${list(words.map((w) => w[1]), "og")}`];
    });
    said.push([`${parts.map((x) => x[0]).join(", ")}.`, `${parts.map((x) => x[1]).join(", ")}.`]);
  } else {
    const loads = courses.flatMap(({ code, stats }) => ((stats?.evaluations.workload.votes ?? 0) >= 30 && stats?.evaluations.workload.average != null ? [{ code, load: stats.evaluations.workload.average }] : []));
    const least = Math.min(...loads.map((l) => l.load));
    const lightest = loads.filter((l) => Number((l.load - least).toFixed(1)) < 0.3).map((l) => l.code);
    if (loads.length === courses.length && lightest.length < courses.length) {
      named.push("workload");
      said.push([`${list(lightest, "and")} ${lightest.length > 1 ? "have" : "has"} the lightest workload.`, `${list(lightest, "og")} har den letteste arbejdsbyrde.`]);
    }
  }
  return said.length ? { text_en: said.map((x) => x[0]).join(" "), text_da: said.map((x) => x[1]).join(" "), named } : undefined;
}

function getCourses(p: URLSearchParams): [number, unknown] {
  const year = p.get("academic_year");
  const courses: S["CourseOut"][] = [];
  const not_found: S["NotFound"][] = [];
  for (const raw of p.getAll("codes")) {
    const code = raw.toUpperCase();
    // The course behind the example numbers on /methodology: 00105's numbers under the real code.
    const c = code === "02451" ? { ...COURSES.find((x) => x.code === "00105")!, code } : COURSES.find((x) => x.code === code);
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
  const in_short = p.getAll("include").includes("in_short") ? inShort(courses) : undefined;
  return [200, { release_id: 1, data_as_of: DATA_AS_OF, courses, not_found, next_steps: [], ...(in_short && { in_short }) } satisfies S["GetCoursesOut"]];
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
  const fitTerms = f.fits_terms ?? [];
  const plan = b.plan_json ? normalise(b.plan_json) : null;
  if ((fitTerms.length || f.prereqs_met) && !plan) return [422, { code: "plan_required", message: "fits_terms and prereqs_met need a plan.", fix: "Add plan_json." }];
  const fitsOf = (c: S["CourseOut"]) => (plan && fitTerms.length ? fitTerms.filter((t) => fitsAt(plan, c, t, !!f.prereqs_met)) : null);
  const pool = COURSES.filter((c) => !c.discontinued && !known.includes(c.code))
    .filter((c) => !fitTerms.length || fitsOf(c)!.length > 0)
    .filter((c) => !f.prereqs_met || fitTerms.length || prereqsMet(plan!, c, null))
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
      return { ...hit(c), fits_terms: fitsOf(c), score: breakdown.reduce((s, x) => s + x.contribution, 0), breakdown, reasons: [{ kind: "similar_to" as const, similar_to: breakdown[0]?.code ?? null }] };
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
      items: withGrades(items.slice(start, start + limit), b.include),
      next_cursor: start + limit < items.length ? String(start + limit) : null,
      basket_used: known,
      basket_ignored: basket.filter((c) => !known.includes(c)).map((code) => ({ code, reason: "unknown_code" as const })),
      text_weight: text ? (known.length ? 0.5 : 1) : 0,
      prereqs_unlocked: { count: unlocked.length, courses: unlocked.sort((x, y) => Number(y.mandatory_met) - Number(x.mandatory_met)) },
      next_steps: [],
    } satisfies S["RecommendCoursesOut"],
  ];
}

/** parse_study_planner_text: every 5-character course code (digits, or letters and digits) in the text; a line without one was not read. */
function parse(text: string): S["ParseStudyPlannerTextOut"] {
  const CODE = /\b(?:\d{5}|[A-Z]{2}\d{3})\b/g;
  const codes = [...new Set(text.toUpperCase().match(CODE) ?? [])];
  const unread = text.split("\n").filter((l) => l.trim() && !l.toUpperCase().match(CODE));
  return { items: codes.map((code) => ({ code, term: null, status: "passed", grade: null })), unrecognised_lines_untrusted: unread.slice(0, 100).map((l) => l.slice(0, 200)), next_steps: [] };
}


// --- the planner ------------------------------------------------------------------------------
// validate_plan with a small subset of the real checks (backend/dtuca/domain/plan.py): unknown course, not offered,
// schedule clash (same weekly block, or two courses in one 3-week period), missing mandatory prerequisite, and ECTS
// per semester against the target. Deterministic fix_ops: move to the nearest later term where the course runs and
// clashes with nothing.
type PlanIn = S["PlanJsonIn"];
type Item = { item_id: string; code: string; start_term: string; span_periods: number; status: S["PlanItemOut"]["status"] };

function normalise(plan: PlanIn): Item[] {
  return plan.items.map((i, n) => {
    const c = COURSES.find((x) => x.code === i.code.toUpperCase());
    return { item_id: i.item_id ?? `i${n + 1}`, code: i.code.toUpperCase(), start_term: i.start_term, span_periods: i.span_periods ?? c?.span_periods ?? 1, status: i.status ?? "planned" };
  });
}

const info = (code: string) => COURSES.find((x) => x.code === code);
const terms = (i: Item) => spanTerms(i.start_term, i.span_periods, info(i.code)?.duration_weeks);
const runs = (code: string, term: string) => !!info(code)?.offered_periods.includes(period(term));
/** Where two items collide: the first shared term and the weekly slot (E1A), null in a 3-week period. */
function clashAt(a: Item, b: Item): { term: string; slot: string | null } | null {
  /** The alternative sets of blocks (2A) of the course in a season; as the backend, no slot of the season = all of them. */
  const alts = (i: Item, t: string) => {
    const c = info(i.code);
    const letter = period(t) === "autumn" ? "E" : "F";
    const all = c?.schedule_groups?.length ? c.schedule_groups : [c?.slots ?? []];
    const mine = all.map((g) => g.filter((s) => s[0] === letter).map((s) => s.slice(1))).filter((g) => g.length);
    return mine.length ? mine : [all.flat().map((s) => s.slice(1))].filter((g) => g.length);
  };
  for (const t of terms(a).filter((t) => terms(b).includes(t))) {
    if (!["autumn", "spring"].includes(period(t))) return { term: t, slot: null }; // one 3-week period
    // a clash needs every alternative of one to overlap every alternative of the other
    let first: string | undefined;
    let free = false;
    for (const x of alts(a, t)) for (const y of alts(b, t)) {
      const common = x.find((s) => y.includes(s));
      if (common === undefined) free = true;
      else first ??= common;
    }
    if (!free && first) return { term: t, slot: `${period(t) === "autumn" ? "E" : "F"}${first}` };
  }
  return null;
}
const clash = (a: Item, b: Item) => clashAt(a, b) !== null;
/** Mandatory OR-groups satisfied by a passed item, or one over before `term` (null: any item of the plan). */
const prereqsMet = (plan: Item[], c: S["CourseOut"], term: string | null) =>
  (c.prerequisites ?? [])
    .filter((g) => g.kind === "mandatory")
    .every((g) => plan.some((p) => p.status !== "failed" && g.any_of.includes(p.code) && (term === null || p.status === "passed" || ordinal(terms(p).at(-1)!) < ordinal(term))));
/** SRCH-04: could the course start in `term`: not in the plan, offered then, no clash, (optionally) prerequisites met. */
function fitsAt(plan: Item[], c: S["CourseOut"], term: string, prereqs: boolean): boolean {
  const live = plan.filter((p) => p.status !== "failed" && info(p.code));
  if (live.some((p) => p.code === c.code) || !runs(c.code, term)) return false;
  const cand: Item = { item_id: "new", code: c.code, start_term: term, span_periods: c.span_periods ?? 1, status: "planned" };
  return !live.some((p) => clash(cand, p)) && (!prereqs || prereqsMet(live, c, term));
}
function moveFix(x: Item, others: Item[]): S["FixOpOut"][] {
  for (let d = 1; d <= 6; d++) {
    const t = addTerms(x.start_term, d);
    if (runs(x.code, t) && !others.some((o) => clash({ ...x, start_term: t }, o))) return [{ type: "update", item_id: x.item_id, start_term: t, code: null }];
  }
  return [];
}

/**
 * validate_plan's `requirements` for the one MSc programme the mock knows (PLAN-13, CAT-16). The intake comes from the
 * plan's first term by the PLAN-05 semester rule, items before it are not counted, and an intake before the programme's
 * first covered one gets none, like the real tool. Foundation: two mandatory 5 ECTS groups; programme: "choose 2 of 3"
 * and one mandatory course; any other course counts as an elective.
 */
function requirements(plan: PlanIn, active: Item[]): S["RequirementsOut"] | null {
  const intake = intakeOf(plan.start_term ?? "");
  if (plan.programme !== CSE.code || !(ordinal(intake) >= ordinal(CSE.intake_from))) return null;
  const counted = active.filter((i) => ordinal(i.start_term) >= ordinal(intake));
  const ects = (i: Item) => info(i.code)?.ects ?? 0;
  const group = (id: string, label: string, codes: string[], min_courses: number, max_ects: number | null): S["GroupProgressOut"] => {
    const mine = counted.filter((i) => codes.includes(i.code)).slice(0, Math.max(min_courses, 1));
    const cap = (i: Item) => Math.min(max_ects ?? Infinity, ects(i));
    return { id, label, codes, min_courses, min_ects: null, max_ects, planned_ects: mine.reduce((a, i) => a + cap(i), 0), passed_ects: mine.filter((i) => i.status === "passed").reduce((a, i) => a + cap(i), 0), courses: mine.map((i) => i.code), met: mine.length >= min_courses };
  };
  const foundation = [group("sustainability", "Quantitative sustainability", ["12100", "12101", "12105", "12106"], 1, 5), group("innovation", "Innovation in engineering", ["38400", "38402", "38404"], 1, 5)];
  const programme = [group("core", "Core courses", ["00101", "00102", "00110"], 2, null), group("project", "Project", ["00105"], 1, null)];
  const inGroups = new Map([...foundation.map((g) => [g, "foundation"] as const), ...programme.map((g) => [g, "programme"] as const)].flatMap(([g, kind]) => g.courses.map((c) => [c, kind] as const)));
  const elective = counted.filter((i) => !inGroups.has(i.code));
  const sum = (gs: S["GroupProgressOut"][], k: "planned_ects" | "passed_ects") => gs.reduce((a, g) => a + g[k], 0);
  const cat = (kind: S["CategoryProgressOut"]["kind"], required: number, groups: S["GroupProgressOut"][]): S["CategoryProgressOut"] => ({ kind, required_ects: required, planned_ects: sum(groups, "planned_ects"), passed_ects: sum(groups, "passed_ects"), groups });
  const free = (k: "planned" | "passed") => elective.filter((i) => k === "planned" || i.status === "passed").reduce((a, i) => a + ects(i), 0);
  const thesis = plan.thesis?.ects ?? 0;
  return {
    programme: CSE.code,
    programme_name: CSE.name,
    intake,
    total_ects: 120,
    source_url: CSE.source_url,
    spec_url: CSE.source_url,
    categories: [cat("foundation", 10, foundation), cat("programme", 50, programme), { kind: "elective", required_ects: 30, planned_ects: free("planned") + Math.max(thesis - 30, 0), passed_ects: free("passed"), groups: [] }, { ...cat("thesis", 30, []), planned_ects: Math.min(thesis, 30) }],
    item_category: counted.map((i) => ({ item_id: i.item_id, category: inGroups.get(i.code) ?? "elective" })),
    not_counted: active.filter((i) => !counted.includes(i)).map((i) => i.item_id),
    notes_untrusted: ["Electives: any MSc course at DTU. Up to 10 ECTS may be bachelor-level courses.", "The project (00105) has to be approved by the head of studies."],
  };
}

function validate(plan: PlanIn): S["ValidatePlanOut"] {
  const items = normalise(plan);
  const active = items.filter((i) => i.status !== "failed" && info(i.code));
  const issues: S["IssueOut"][] = [];
  const issue = (code: string, severity: S["IssueOut"]["severity"], item: Item | null, message: string, fix_ops: S["FixOpOut"][] = [], related: string[] = [], term: string | null = null, facts: Partial<S["IssueOut"]> = {}) =>
    issues.push({
      code,
      severity,
      item_id: item?.item_id ?? null,
      message,
      fix_ops,
      related_item_ids: related,
      codes: [...(item ? [item.code] : []), ...related.map((id) => items.find((i) => i.item_id === id)?.code ?? "").filter(Boolean)],
      term: term ?? item?.start_term ?? null,
      missing_any_of: [],
      slot: null,
      exam_slot: null,
      offered_periods: [],
      ects: null,
      target: null,
      ...facts,
    });
  for (const i of items) if (!info(i.code)) issue("unknown_course", "error", i, `${i.code} is not in the catalogue.`, [{ type: "remove", item_id: i.item_id, code: null, start_term: null }]);
  for (const [n, a] of active.entries()) {
    for (const b of active.slice(n + 1)) {
      if (a.status === "passed" && b.status === "passed") continue;
      const at = clashAt(a, b);
      if (at) {
        const [mover, other] = b.status === "passed" ? [a, b] : [b, a];
        issue("schedule_clash", "error", mover, `${a.code} and ${b.code}: same weekly slot.`, moveFix(mover, active.filter((o) => o !== mover)), [other.item_id], at.term, { slot: at.slot });
      }
    }
  }
  for (const x of active.filter((i) => i.status === "planned" || i.status === "enrolled")) {
    if (!runs(x.code, x.start_term)) issue("not_offered", "warning", x, `${x.code} is not offered in ${x.start_term}.`, moveFix(x, active.filter((o) => o !== x)), [], null, { offered_periods: info(x.code)?.offered_periods ?? [] });
    for (const g of (info(x.code)?.prerequisites ?? []).filter((g) => g.kind === "mandatory")) {
      const ok = active.some((p) => g.any_of.includes(p.code) && (p.status === "passed" || ordinal(terms(p).at(-1)!) < ordinal(x.start_term)));
      if (!ok) issue("mandatory_prereq_missing", "error", x, `${x.code} needs ${g.any_of.join(" or ")} before it (mandatory).`, [], active.filter((p) => g.any_of.includes(p.code)).map((p) => p.item_id), null, { missing_any_of: g.any_of.filter((c) => c !== x.code) });
    }
    for (const g of (info(x.code)?.prerequisites ?? []).filter((g) => g.kind === "recommended"))
      if (!active.some((p) => g.any_of.includes(p.code))) issue("recommended_prereq_missing", "info", x, `${x.code} builds on ${g.any_of.join(" or ")}.`, [], [], null, { missing_any_of: g.any_of });
  }
  const byTerm = new Map<string, { ects: number; passed: number }>();
  for (const i of active) {
    const ts = terms(i);
    const weeks = ts.map((t) => (["autumn", "spring"].includes(period(t)) ? 13 : 3));
    ts.forEach((t, k) => {
      const share = ((info(i.code)?.ects ?? 0) * weeks[k]) / weeks.reduce((a, b) => a + b, 0);
      const row = byTerm.get(t) ?? { ects: 0, passed: 0 };
      row.ects += share;
      if (i.status === "passed") row.passed += share;
      byTerm.set(t, row);
    });
  }
  // Like the real one: the thesis counts in full where it starts.
  if (plan.thesis) byTerm.set(plan.thesis.start_term, { passed: 0, ...byTerm.get(plan.thesis.start_term), ects: (byTerm.get(plan.thesis.start_term)?.ects ?? 0) + plan.thesis.ects });
  const target = plan.ects_target ?? 30;
  const semesters = new Map<number, { first: string; ects: number }>();
  for (const [t, v] of [...byTerm].sort((a, b) => ordinal(a[0]) - ordinal(b[0]))) {
    const s = semesters.get(semesterOf(t)) ?? { first: t, ects: 0 };
    s.ects += v.ects;
    semesters.set(semesterOf(t), s);
  }
  for (const s of semesters.values()) {
    if (Math.abs(s.ects - target) > 5) issue("ects_off_target", "warning", null, `The semester from ${s.first} has ${s.ects} ECTS; the target is ${target}.`, [], [], s.first, { ects: Math.round(s.ects * 100) / 100, target });
  }
  const counts = { error: 0, warning: 0, info: 0 };
  for (const i of issues) counts[i.severity]++;
  return {
    release_id: 1,
    data_as_of: DATA_AS_OF,
    plan: { title_untrusted: plan.title ?? null, description_untrusted: null, programme_untrusted: plan.programme ?? null, start_term: plan.start_term ?? null, ects_target: target, tags_untrusted: [], items },
    issues,
    issue_counts: counts,
    issues_truncated: false,
    ects_by_term: [...byTerm].sort((a, b) => ordinal(a[0]) - ordinal(b[0])).map(([term, v]) => ({ term, ects: v.ects, passed_ects: v.passed })),
    ects_by_group: [],
    requirements: requirements(plan, active),
    next_steps: [],
  };
}

function validateIn(b: S["ValidatePlanIn"]): [number, unknown] {
  let plan = b.plan_json ?? null;
  if (b.plan_link) {
    try {
      const payload = b.plan_link.split("#").at(-1)!.replace(/^v1\./, "");
      plan = JSON.parse(inflateSync(Buffer.from(payload, "base64url")).toString());
    } catch {
      return [422, { code: "invalid_input", message: "The payload is not deflate-compressed.", fix: "Check the link." }];
    }
  }
  if (!plan) return [422, { code: "invalid_input", message: "Give plan_json or plan_link.", fix: "Add one." }];
  if (plan.thesis && /^(bsc|beng)\b/i.test(plan.programme ?? "")) return [422, { code: "thesis_not_allowed", message: "A bachelor's plan has no master's thesis.", fix: "Remove the thesis." }];
  return [200, validate(plan)];
}

function link(b: S["MakePlanLinkIn"]): [number, unknown] {
  const withStatus = b.include_status || b.include_grades;
  const plan = { ...b.plan_json, items: b.plan_json.items.map((i) => ({ ...i, status: withStatus ? i.status : ("planned" as const) })) };
  const checked = validate(plan);
  const body = {
    ...plan,
    items: checked.plan.items.map((n, k) => ({ ...n, ...(b.include_grades && plan.items[k].grade != null ? { grade: plan.items[k].grade } : {}), ...(plan.items[k].suggested ? { suggested: true } : {}) })),
  };
  const payload = "v1." + deflateSync(JSON.stringify(body)).toString("base64url");
  return [200, { url: `http://compass.example/plan/import#${payload}`, includes_status: withStatus, includes_grades: b.include_grades, issues: checked.issues, issue_counts: checked.issue_counts, release_id: 1, data_as_of: DATA_AS_OF, next_steps: [] }];
}

/** A calendar with one event per slot of the plan's courses in the asked terms; its contents are not checked here. */
function calendar(b: S["ExportPlanIn"]): [number, unknown] {
  const items = b.plan_json?.items ?? [];
  const events = items.flatMap((i) => info(i.code)?.slots ?? []);
  const untimed = items.filter((i) => !info(i.code)?.slots.length).map((i) => ({ item_id: i.item_id ?? "", code: i.code, term: i.start_term, reason: "schedule_unknown" as const }));
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flatMap((slot) => ["BEGIN:VEVENT", `SUMMARY:${slot}`, "END:VEVENT"]), "END:VCALENDAR", ""].join("\r\n");
  return [200, { format: "ics", ics, event_count: events.length, skipped_terms: untimed, thesis: null, release_id: 1, data_as_of: DATA_AS_OF, next_steps: [] } satisfies S["ExportPlanOut"]];
}

function templates(): S["ListTemplatesOut"] {
  const ects = TEMPLATE.items.reduce((s, i) => s + (info(i.code)?.ects ?? 0), 0);
  return {
    release_id: 1,
    data_as_of: DATA_AS_OF,
    next_cursor: null,
    next_steps: [],
    templates: [
      {
        template_id: TEMPLATE.template_id,
        title_untrusted: TEMPLATE.title_untrusted,
        kind: "starter",
        programme: TEMPLATE.programme,
        programme_name: TEMPLATE.programme_name,
        start_term: TEMPLATE.start_term,
        item_count: TEMPLATE.items.length,
        suggested_count: TEMPLATE.items.filter((i) => i.suggested).length,
        ects_total: ects,
        generated_from_release_id: 1,
      },
    ],
  };
}

/** get_shared_plan: shifted by whole years; a spring start realigns (autumn items one year later) with a warning. */
function shared(b: S["GetSharedPlanIn"]): [number, unknown] {
  if (b.template_id !== TEMPLATE.template_id) return [404, { code: "template_not_found", message: "No such template.", fix: "Use list_templates." }];
  const start = b.start_term ?? TEMPLATE.start_term;
  const years = Number(start.slice(0, 4)) - Number(TEMPLATE.start_term.slice(0, 4));
  const realigned = period(start) === "spring";
  const items = TEMPLATE.items.map((i) => {
    const autumnSemester = ["autumn", "jan"].includes(period(i.start_term));
    const t = addTerms(i.start_term, (years + (realigned && autumnSemester ? 1 : 0)) * 6);
    return { ...i, start_term: t, ects: info(i.code)?.ects ?? null, title_untrusted: info(i.code)?.title_en ?? null, warnings: [] };
  });
  const plan_json = { title: null, start_term: start, ects_target: 30, items: items.map((i) => ({ item_id: i.item_id, code: i.code, start_term: i.start_term, span_periods: i.span_periods, status: "planned" as const, suggested: i.suggested })) };
  return [
    200,
    {
      template_id: TEMPLATE.template_id,
      kind: "starter",
      title_untrusted: TEMPLATE.title_untrusted,
      description_untrusted: null,
      programme: TEMPLATE.programme,
      programme_name: TEMPLATE.programme_name,
      tags_untrusted: [],
      template_start_term: TEMPLATE.start_term,
      start_term: start,
      shifted_years: years,
      realigned,
      warnings: realigned ? ["Autumn and January courses moved to the next autumn: check prerequisites."] : [],
      items,
      plan_json,
      generated_from_release_id: 1,
      release_id: 1,
      data_as_of: DATA_AS_OF,
      next_steps: [],
    },
  ];
}

const calls: string[] = [];
// The signed-in student's one personal access token (/account).
const TOKEN = { token_id: "t1", name_untrusted: "Claude Code on my laptop", scopes: ["plans:read", "plans:write"], created_at: "2026-12-01T10:00:00Z", last_used_at: "2026-12-02T09:30:00Z" };

// The assistant student's account plan (cookie `dtuca_session=assistant`), changed by the scripted turn and by Undo.
let assistantPlan = ACCOUNT_PLAN;
/** What the assistant asked this student for in a `[mock:delete]` turn, until it is answered. */
let assistantAsks: S["ApprovalOut"][] = [];
const version = (v: number, actor_kind: string) => ({ ...ACCOUNT_PLAN.history[0], version: v, actor_kind });
let release = 1;
let thresholdOverrides: Record<string, number> = {};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/__calls") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(url.searchParams.has("keep") ? calls : calls.splice(0)));
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  if (url.pathname === "/__thresholds") {
    thresholdOverrides = JSON.parse(body || "{}");
    release += 1;
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ release }));
  }
  // Web sign-in (#87), kept out of the call log: signed in when the browser sends `dtuca_session=mock`.
  if (url.pathname.startsWith("/api/auth/") && !process.env.MOCK_GENERIC_404) {
    const signedIn = /(?:^|;\s*)dtuca_session=(?:mock|assistant)(?:;|$)/.test(req.headers.cookie ?? "");
    res.writeHead(url.pathname === "/api/auth/me" || url.pathname === "/api/auth/logout" ? 200 : 404, {
      "content-type": "application/json",
      ...(url.pathname === "/api/auth/logout" ? { "set-cookie": "dtuca_session=; Path=/; Max-Age=0" } : {}),
    });
    return res.end(JSON.stringify(url.pathname === "/api/auth/me" ? { user: signedIn ? { display_name: "Ada" } : null, account_url: "https://id.example.com/account", assistant: true } : { redirect_to: "/" }));
  }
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
    const formulas = DATASET.formulas?.map((f) => ({ ...f, thresholds: f.thresholds.map((t) => ({ ...t, value: thresholdOverrides[t.name] ?? t.value })) }));
    // The workload of every current course, for the compass (include=workloads).
    const workloads = COURSES.filter((c) => !c.discontinued && c.stats?.evaluations.workload.average != null)
      .map((c) => ({ code: c.code, title_en: c.title_en, title_da: c.title_da, department_code: c.department_code, workload: c.stats!.evaluations.workload.average!, avg_grade: c.stats!.grade.avg_grade, votes: c.stats!.evaluations.workload.votes }))
      .sort((a, b) => a.code.localeCompare(b.code));
    const info = { ...DATASET, release_id: release, ...(url.searchParams.getAll("include").includes("workloads") ? { workloads } : {}) };
    return send(200, url.searchParams.getAll("include").includes("formulas") ? { ...info, formulas } : { ...info, formulas: [] });
  }
  if (url.pathname === "/api/v1/report_data_issue") {
    const input = JSON.parse(body || "{}");
    if (!COURSES.some((c) => c.code === input.course_code)) return send(404, { code: "course_not_found", message: "No such course.", fix: "Find the code with search_courses." });
    if (String(input.note ?? "").includes("[mock:429]")) return send(429, { code: "rate_limited", message: "Too many reports from this address.", fix: "Wait about 5 minutes.", retry_after_seconds: 240 });
    if (String(input.note ?? "").includes("[mock:503]")) return send(503, { code: "catalogue_loading", message: "The catalogue is loading.", fix: "Retry in a few seconds." });
    return send(200, { report_id: "00000000-0000-4000-8000-000000000001", status: "received", course_code: input.course_code, dataset_release_id: release, data_as_of: DATA_AS_OF, next_steps: [] });
  }
  const assistantUser = /(?:^|;\s*)dtuca_session=assistant(?:;|$)/.test(req.headers.cookie ?? "");
  const signedIn = assistantUser || /(?:^|;\s*)dtuca_session=mock(?:;|$)/.test(req.headers.cookie ?? "");
  if (/^\/api\/assistant\/[\w-]+\/messages$/.test(url.pathname)) {
    const content = String(JSON.parse(body || "{}").content ?? "");
    if (!signedIn) return send(401, { code: "auth_required", message: "You are not signed in.", fix: "Sign in." });
    if (!content) return send(422, { code: "invalid_input", message: "content: Field required", fix: "Send a message." });
    if (content.includes("[mock:429]")) return send(429, { code: "assistant_quota_exceeded", message: "You have used today's tokens.", fix: "Ask again after midnight (UTC)." });
    if (content.includes("[mock:budget]")) return send(429, { code: "assistant_budget_exhausted", message: "This month's budget is used.", fix: "Ask again next month." });
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
    const sse = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    if (content.includes("[mock:break]")) return res.end(); // the stream breaks off before an answer
    if (content.includes("[mock:slow]")) return void sse("tool_call", { name: "search_courses" }); // it goes on until Stop
    if (content.includes("[mock:delete]")) {
      sse("tool_call", { name: "delete_plan" });
      assistantAsks = [{ ...APPROVAL, approval_id: crypto.randomUUID(), plan_title_untrusted: "Plan B with more robotics", requested_by: "assistant", client_id_untrusted: null, created_at: new Date().toISOString() }];
      sse("tool_result", { name: "delete_plan", ok: true });
      sse("delta", { text: "Should I delete this plan? It can't be undone. Hold the button to say yes." });
      sse("done", { tokens_in: 10, tokens_out: 5 });
      return res.end();
    }
    if (content.includes("[mock:courses]")) {
      for (const text of ["Two courses fit: [00105 Test](/course/00105) and ", "[00106](/course/00106). Both run in the autumn."]) sse("delta", { text });
      sse("done", { tokens_in: 10, tokens_out: 5 });
      return res.end();
    }
    sse("tool_call", { name: "edit_plan" });
    if (assistantUser) assistantPlan = { ...assistantPlan, version: assistantPlan.version + 1, pending_approvals: [], history: [version(assistantPlan.version + 1, "assistant"), ...assistantPlan.history] };
    sse("tool_result", { name: "edit_plan", ok: true });
    for (const text of ["I moved ", "[00105 Test](/course/00105) for you. ", "Details: [here](https://evil.test/?d=secret) **done**."]) sse("delta", { text });
    sse("done", { tokens_in: 10, tokens_out: 5 });
    return res.end();
  }
  if (url.pathname === "/api/v1/restore_plan_version" && assistantUser) {
    const { version: to } = JSON.parse(body || "{}");
    assistantPlan = { ...assistantPlan, version: assistantPlan.version + 1, history: [version(assistantPlan.version + 1, "web"), ...assistantPlan.history] };
    return send(200, { plan_id: ACCOUNT_PLAN.plan_id, status: "applied", version: assistantPlan.version, previous_version: to });
  }
  const SIGNED_IN_TOOLS = ["/api/v1/list_approvals", "/api/v1/decide_approval", "/api/v1/create_plan", "/api/v1/edit_plan", "/api/v1/get_me", "/api/v1/list_personal_tokens", "/api/v1/create_personal_token", "/api/v1/get_plan", "/api/v1/delete_plan"];
  if (SIGNED_IN_TOOLS.includes(url.pathname) && !signedIn) return send(401, { code: "auth_required", message: "You are not signed in.", fix: "Sign in." });
  if (url.pathname === "/api/v1/list_approvals") return send(200, { approvals: assistantUser ? assistantAsks : [APPROVAL, OLD_SHARE] });
  if (url.pathname === "/api/v1/decide_approval") {
    const { approval_id, decision } = JSON.parse(body || "{}");
    assistantAsks = assistantAsks.filter((a) => a.approval_id !== approval_id);
    if (approval_id === OLD_SHARE.approval_id && decision === "approve") return send(409, { code: "shared_by_link_only", message: "A plan is shared only by its link now, so this old request cannot be approved.", fix: "Reject it. To give someone the plan, use make_plan_link." });
    return send(200, { status: decision === "approve" ? "deleted" : "rejected", approval_id, plan_id: APPROVAL.plan_id, plan_version: 2 });
  }
  if (url.pathname === "/api/v1/create_plan") return send(200, { plan_id: "00000000-0000-4000-8000-0000000000c1", version: 1 });
  if (url.pathname === "/api/v1/edit_plan") return send(200, { plan_id: ACCOUNT_PLAN.plan_id, version: 2 });
  if (url.pathname === "/api/v1/list_personal_tokens") return send(200, { max_tokens: 10, tokens: [TOKEN], signed_in_recently: true });
  if (url.pathname === "/api/v1/create_personal_token") return send(200, { ...TOKEN, token_id: "t2", name_untrusted: JSON.parse(body || "{}").name, scopes: JSON.parse(body || "{}").scopes, last_used_at: null, token: "dtuca_pat_mock0123456789abcdefghijklmnopqrstuvwxyz" });
  if (url.pathname === "/api/v1/get_me") return send(200, { display_name_untrusted: "Ada", programme: "cse", start_term: "2024-autumn", locale: "en", plans: [{ plan_id: ACCOUNT_PLAN.plan_id, title_untrusted: ACCOUNT_PLAN.title_untrusted, version: 1, visibility: "private", item_count: 1, updated_at: APPROVAL.created_at }], max_plans: 20, ...(/(?:^|;\s*)mock_agent=1(?:;|$)/.test(req.headers.cookie ?? "") ? { agent_connected: true } : {}) });
  if (url.pathname === "/api/v1/get_plan") return send(200, assistantUser ? assistantPlan : ACCOUNT_PLAN);
  if (url.pathname === "/api/v1/delete_plan") return send(200, { status: "deleted", plan_id: ACCOUNT_PLAN.plan_id });
  if (url.pathname === "/api/v1/search_courses" && req.method === "POST") return send(...searchPost(JSON.parse(body || "{}")));
  // The API takes at most 200 letters (SearchCoursesIn.query).
  if (url.pathname === "/api/v1/search_courses" && (url.searchParams.get("query") ?? "").length > 200) return send(422, { code: "invalid_input", message: "query: at most 200 characters.", fix: "Shorten it." });
  if (url.pathname === "/api/v1/search_courses") return send(200, search(url.searchParams));
  if (url.pathname === "/api/v1/parse_search_intent") return send(200, intent(String(JSON.parse(body || "{}").text ?? "")));
  if (url.pathname === "/api/v1/get_courses") return send(...getCourses(url.searchParams));
  if (url.pathname === "/api/v1/recommend_courses") return send(...recommend(JSON.parse(body || "{}")));
  if (url.pathname === "/api/v1/parse_study_planner_text") return send(200, parse(JSON.parse(body || "{}").text ?? ""));
  if (url.pathname === "/api/v1/validate_plan") return send(...validateIn(JSON.parse(body || "{}")));
  if (url.pathname === "/api/v1/export_plan") return send(...calendar(JSON.parse(body || "{}")));
  if (url.pathname === "/api/v1/make_plan_link") return send(...link(JSON.parse(body || "{}")));
  if (url.pathname === "/api/v1/list_templates") return send(200, templates());
  if (url.pathname === "/api/v1/get_shared_plan") return send(...shared(JSON.parse(body || "{}")));
  send(404, { code: "not_found", message: "Not Found", fix: "See /openapi.json." });
}).listen(port, () => console.log(`mock api on http://localhost:${port}`));
