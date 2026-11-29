// Server-side API client. Types come from lib/api/schema.d.ts (`just gen-client`, never hand-edited).
// Pages render per request with Next's fetch cache off (02-architecture §4.6): the CDN is the only cache.
import createClient from "openapi-fetch";
import type { components, paths } from "./schema";

export type Schemas = components["schemas"];
export type Course = Schemas["CourseOut"];
export type CourseHit = Schemas["CourseHit"];
export type DatasetInfo = Schemas["GetDatasetInfoOut"];
export type SearchQuery = NonNullable<paths["/api/v1/search_courses"]["get"]["parameters"]["query"]>;
export type CoursesQuery = paths["/api/v1/get_courses"]["get"]["parameters"]["query"];

export const API_URL = process.env.API_URL || "http://localhost:8000";

const client = createClient<paths>({ baseUrl: API_URL, cache: "no-store" });

/** A failed API call. `status` 0 means the API could not be reached. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    // The 404 body of get_courses also carries `not_found` (not yet in the OpenAPI ErrorBody schema).
    readonly body: (Schemas["ErrorBody"] & { not_found?: Schemas["NotFound"][] }) | null,
  ) {
    super(body?.message ?? `API ${status}`);
  }
}

/** The API is loading a new catalogue (503) or can't be reached: pages show <Unavailable />. */
export const isUnavailable = (e: unknown) => e instanceof ApiError && (e.status === 503 || e.status === 0);

async function unwrap<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  let res;
  try {
    res = await call;
  } catch {
    throw new ApiError(0, null);
  }
  if (res.data !== undefined) return res.data;
  throw new ApiError(res.response.status, (res.error as ApiError["body"]) ?? null);
}

export const api = {
  searchCourses: (query: SearchQuery) => unwrap(client.GET("/api/v1/search_courses", { params: { query } })),
  getCourses: (query: CoursesQuery) => unwrap(client.GET("/api/v1/get_courses", { params: { query } })),
  datasetInfo: () => unwrap(client.GET("/api/v1/get_dataset_info")),
};

/** `GET /v1/tools`: the registry's tool list as OpenAI function definitions (not part of the OpenAPI schema). */
export async function listTools(): Promise<{ name: string; description: string }[]> {
  const res = await fetch(`${API_URL}/v1/tools`, { cache: "no-store" });
  if (!res.ok) throw new ApiError(res.status, null);
  const tools: { function: { name: string; description: string } }[] = await res.json();
  return tools.map((t) => ({ name: t.function.name, description: t.function.description }));
}

/** Footer freshness: the newest of the dataset's dates, or null when the API is unavailable. */
export async function dataAsOf(): Promise<string | null> {
  try {
    const { data_as_of: d } = await api.datasetInfo();
    return [d.info, d.grades, d.evals].filter((x): x is string => !!x).sort().at(-1) ?? null;
  } catch {
    return null;
  }
}
