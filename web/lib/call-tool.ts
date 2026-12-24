// A student's own call to a registry tool from the browser, with the session cookie (CSRF: the api checks Sec-Fetch-Site / Origin).
import type { paths } from "./api/schema";

type ToolPath = { [P in keyof paths]: paths[P] extends { post: { requestBody?: unknown } } ? P : never }[keyof paths];
type Out<P extends ToolPath> = paths[P] extends { post: { responses: { 200: { content: { "application/json": infer O } } } } } ? O : never;
type ReadPath = { [P in keyof paths]: paths[P] extends { get: { responses: { 200: { content: { "application/json": object } } } } } ? P : never }[keyof paths];
type Read<P extends ReadPath> = paths[P] extends { get: { responses: { 200: { content: { "application/json": infer O } } } } } ? O : never;
/** `body` only when it worked. Otherwise `code` and `message` are the server's, or missing; `status` 0: no answer. */
export type Answer<T> = { status: number; body: T; code?: undefined; message?: undefined } | { status: number; body: null; code?: string; message?: string };

const WAIT_MS = 10_000;

async function ask<T>(path: string, init: RequestInit): Promise<Answer<T>> {
  try {
    const r = await fetch(path, { signal: AbortSignal.timeout(WAIT_MS), ...init });
    const body = await r.json().catch(() => null);
    if (r.ok && body) return { status: r.status, body };
    return { status: r.status, body: null, code: body?.code, message: body?.message };
  } catch {
    return { status: 0, body: null };
  }
}

export const callTool = <P extends ToolPath>(path: P, input: object = {}, options: { keepalive?: boolean } = {}): Promise<Answer<Out<P>>> =>
  ask(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input), ...options });

/** A tool that only reads the public catalogue, as a GET the CDN can answer. */
export const readTool = <P extends ReadPath>(path: P, query: [string, string][] = []): Promise<Answer<Read<P>>> => ask(query.length ? `${path}?${new URLSearchParams(query)}` : path, {});

// The api leads back to `/` when the way back is longer (MAX_RETURN_TO, backend/dtuca/api/web_auth.py).
const MAX_RETURN_TO = 512;
// "#grades", "#plan=acct:<id>". Anything else can be a whole plan (lib/plan.ts, plan links), and that never reaches the server.
const PLACE = /^#[\w-]{1,40}(=[\w:-]{1,64})?$/;

/** The page as it stands, for coming back to it: its search and the part of the page too. */
export function returnTo({ pathname, search, hash }: Pick<Location, "pathname" | "search" | "hash">): string {
  const page = pathname + search;
  const whole = PLACE.test(hash) ? page + hash : page;
  return [whole, page].find((to) => to.length <= MAX_RETURN_TO) ?? pathname;
}

/** The council sign-in, and back to `to` (this page as it stands unless given). `fresh`: also when signed in, for what needs a sign-in from the last 10 minutes. */
export const signInUrl = (to = returnTo(location), fresh = false) => `/api/auth/login?${fresh ? "reauth=1&" : ""}return_to=${encodeURIComponent(to)}`;
