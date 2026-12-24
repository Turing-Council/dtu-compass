// Server-side API client. Types come from lib/api/schema.d.ts (`just gen-client`, never hand-edited).
// Pages render per request with Next's fetch cache off (02-architecture §4.6): the CDN is the only cache.
// Every path called here is either in openapi.json or on the allow-list in tests/api-paths.test.mjs (AGT-13).
import createClient from "openapi-fetch";
import { cache } from "react";
import { clientIpHeaders } from "../client-ip";
import type { SourceDates } from "../sources";
import { parseThresholds, type Thresholds, thresholdsFresh } from "../thresholds";
import type { components, paths } from "./schema";

export type Schemas = components["schemas"];
export type Course = Schemas["CourseOut"];
export type CourseHit = Schemas["CourseHit"];
export type DatasetInfo = Schemas["GetDatasetInfoOut"];
export type SearchQuery = NonNullable<paths["/api/v1/search_courses"]["get"]["parameters"]["query"]>;
export type CoursesQuery = paths["/api/v1/get_courses"]["get"]["parameters"]["query"];
export type RecommendIn = Schemas["RecommendCoursesIn"];
export type Recommendation = Schemas["Recommendation"];

export const API_URL = process.env.API_URL || "http://localhost:8000";

// No call waits forever on a hung API: after this the call fails like an unreachable API (the route answers 5xx).
const TIMEOUT_MS = 10_000;
const client = createClient<paths>({
  baseUrl: API_URL,
  cache: "no-store",
  fetch: async (req: Request) => {
    for (const [k, v] of Object.entries(await clientIpHeaders())) req.headers.set(k, v); // SEC-03: the visitor's address, issue #74
    return fetch(req, { signal: AbortSignal.any([req.signal, AbortSignal.timeout(TIMEOUT_MS)]) });
  },
});

/** A failed API call. `status` 0 means the API could not be reached. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: Schemas["ErrorBody"] | null,
  ) {
    super(body?.message ?? `API ${status}`);
  }
}

async function unwrap<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  let res;
  try {
    res = await call;
  } catch {
    throw new ApiError(0, null);
  }
  if (res.data !== undefined) return res.data;
  throw new ApiError(res.response.status, (res.error as Schemas["ErrorBody"]) ?? null);
}

export const api = {
  searchCourses: (query: SearchQuery) => unwrap(client.GET("/api/v1/search_courses", { params: { query } })),
  getCourses: (query: CoursesQuery) => unwrap(client.GET("/api/v1/get_courses", { params: { query } })),
  recommendCourses: (body: RecommendIn, signal?: AbortSignal) => unwrap(client.POST("/api/v1/recommend_courses", { body, signal })),
  parseStudyPlannerText: (text: string) => unwrap(client.POST("/api/v1/parse_study_planner_text", { body: { text } })),
  // Explore (I-4): the intent box's sentence → filter chips, and search with a plan (POST: plans never go in a URL).
  parseSearchIntent: (text: string) => unwrap(client.POST("/api/v1/parse_search_intent", { body: { text } })),
  searchCoursesPost: (body: Schemas["SearchCoursesIn"]) => unwrap(client.POST("/api/v1/search_courses", { body })),
  // The planner (PLAN-01…07): stateless checks, links and starter templates; plans themselves stay in the browser.
  validatePlan: (body: Schemas["ValidatePlanIn"]) => unwrap(client.POST("/api/v1/validate_plan", { body })),
  makePlanLink: (body: Schemas["MakePlanLinkIn"]) => unwrap(client.POST("/api/v1/make_plan_link", { body })),
  exportPlan: (body: Schemas["ExportPlanIn"]) => unwrap(client.POST("/api/v1/export_plan", { body })),
  listTemplates: (body: Schemas["ListTemplatesIn"]) => unwrap(client.POST("/api/v1/list_templates", { body })),
  getSharedPlan: (body: Schemas["GetSharedPlanIn"]) => unwrap(client.POST("/api/v1/get_shared_plan", { body })),
  // FDB-01: an anonymous data-issue report (the course page's "Report a data issue"); a 429 carries `retry_after_seconds`.
  reportDataIssue: (body: Schemas["ReportDataIssueIn"]) => unwrap(client.POST("/api/v1/report_data_issue", { body })),
  // Per-request cache: the footer and the search page both need it.
  datasetInfo: cache(() => unwrap(client.GET("/api/v1/get_dataset_info"))),
  // Opt-in (about 2k tokens): only /methodology renders them.
  datasetFormulas: cache(() => unwrap(client.GET("/api/v1/get_dataset_info", { params: { query: { include: ["formulas"] } } }))),
  // Opt-in (more than a thousand entries): only the home page's compass draws them all.
  datasetWorkloads: () => unwrap(client.GET("/api/v1/get_dataset_info", { params: { query: { include: ["workloads"] } } })),
};

/**
 * One full course lookup per request, shared by the course page, its metadata and its not-found
 * page (Next renders not-found.tsx eagerly, so a separate lookup there would double the API calls).
 * Resolves to the course, or to the ApiError for get_courses' own `course_not_found` 404 (the same test as
 * proxy.ts, lib/course-miss.ts); anything else (503, unreachable, a routing 404, a 422) throws, so the route
 * answers with a 5xx.
 */
export const lookupCourse = cache(async (code: string, year: string | undefined): Promise<Course | ApiError> => {
  try {
    const res = await api.getCourses({ codes: [code], detail: "full", academic_year: year });
    return res.courses[0] ?? new ApiError(404, null);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404 && e.body?.code === "course_not_found") return e;
    throw e;
  }
});

/** `GET /v1/tools`: the public tools as OpenAI function definitions (allow-listed: not in openapi.json). */
export async function listTools(): Promise<{ name: string; description: string }[]> {
  const res = await fetch(`${API_URL}/v1/tools`, { cache: "no-store" });
  if (!res.ok) throw new ApiError(res.status, null);
  const tools: { function: { name: string; description: string } }[] = await res.json();
  return tools.map((t) => ({ name: t.function.name, description: t.function.description }));
}

// The display thresholds (#76) are read from get_dataset_info(include=["formulas"]) once per published release (and at
// most every THRESHOLDS_TTL_MS, as an API deploy can change a cut-off without a new release) and kept in this process,
// like the sitemap list: the release id comes from the plain get_dataset_info that the footer already fetches for every
// page, so a steady-state request makes no extra call.
// shortcut: per process, not shared between replicas; each fetches it once per release.
let cachedThresholds: { release: number; at: number; value: Thresholds } | null = null;

/**
 * The thresholds for this release. If the formulas can't be fetched, the last ones known are used; with none known it
 * throws, so the route answers 5xx (never cached by the CDN) instead of rendering with values that may be wrong.
 */
export const getThresholds = cache(async (): Promise<Thresholds> => {
  const { release_id: release } = await api.datasetInfo();
  const known = cachedThresholds;
  if (known && thresholdsFresh(known, release, Date.now())) return known.value;
  try {
    const { release_id, formulas } = await api.datasetFormulas();
    cachedThresholds = { release: release_id, at: Date.now(), value: parseThresholds(formulas) };
    return cachedThresholds.value;
  } catch (e) {
    if (known) return known.value;
    throw e;
  }
});

/** The limits behind the words Low, Normal and High (lib/levels.ts). Empty from an API that does not have them: numbers only. */
export const getLimits = async (): Promise<Schemas["MetricLimitsOut"][]> => (await api.datasetInfo()).metric_limits ?? [];

/** The footer's dates, one per source (CAT-12); empty when the API is unavailable. */
export async function sourceDates(): Promise<SourceDates> {
  try {
    return (await api.datasetInfo()).data_as_of;
  } catch {
    return {};
  }
}
