// The assistant panel's logic (AGT-06, AGT-08, PRIV-05, SEC-06; 02-architecture §6), framework-free so node:test
// loads it: the SSE parser, history trimming, the safe renderer's segments, error wording and the undo decision.

/** One server-sent event of POST /api/assistant/{conversation}/messages (backend/dtuca/api/assistant.py). */
export type SseEvent = { event: string; data: unknown };

/**
 * An incremental SSE parser: feed it decoded text as it arrives, it returns the events completed so far. Each chunk is
 * scanned once (lines end in LF, CRLF or a bare CR, as the SSE spec allows). An event whose data isn't JSON is dropped
 * (the api only sends JSON).
 */
export function sseParser(): (chunk: string) => SseEvent[] {
  let line = "";
  let event = "";
  let data: string[] = [];
  let afterCR = false; // a CR ended the last chunk: an LF starting the next one belongs to it
  return (chunk) => {
    const out: SseEvent[] = [];
    let start = afterCR && chunk.startsWith("\n") ? 1 : 0;
    afterCR = false;
    for (let i = start; i < chunk.length; i++) {
      const c = chunk[i];
      if (c !== "\n" && c !== "\r") continue;
      line += chunk.slice(start, i);
      if (line === "") {
        if (data.length) {
          try {
            out.push({ event: event || "message", data: JSON.parse(data.join("\n")) });
          } catch {
            // not JSON: not one of ours
          }
        }
        event = "";
        data = [];
      } else if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      line = "";
      if (c === "\r" && chunk[i + 1] === "\n") i++;
      else if (c === "\r" && i === chunk.length - 1) afterCR = true;
      start = i + 1;
    }
    line += chunk.slice(start);
    return out;
  };
}

export type Turn = { role: "user" | "assistant"; content: string };
export const MAX_HISTORY_CHARS = 10_000; // the api's MAX_HISTORY_CHARS
const MAX_TURNS = 40;
const MAX_TURN_CHARS = 8000;

/**
 * The newest turns that fit the api's limits: at most 10,000 characters in all and 40 turns, each cut to 8,000; the
 * oldest go first. JS counts UTF-16 units, Python code points: an emoji counts double here, so this errs on the safe side.
 */
export function trimHistory(turns: Turn[], max = MAX_HISTORY_CHARS): Turn[] {
  const out: Turn[] = [];
  let total = 0;
  for (let i = turns.length - 1; i >= 0 && out.length < MAX_TURNS; i--) {
    const content = turns[i].content.slice(0, MAX_TURN_CHARS);
    if (total + content.length > max) break;
    total += content.length;
    out.unshift({ role: turns[i].role, content });
  }
  return out;
}

/** The request's JSON stays under this many bytes: the api's body limit is 64 KB (BodyLimit). */
export const MAX_BODY_BYTES = 60_000;

/**
 * The message's request body: the page context, and the newest earlier turns that fit both the history limit and the
 * byte limit (trimHistory, then the oldest dropped until the encoded JSON fits), so a 413 can't come back every time.
 */
export function requestBody(content: string, turns: Turn[], context: { course_code?: string; plan_id?: string }) {
  const body = { content, history: trimHistory(turns), ...context };
  while (body.history.length && new TextEncoder().encode(JSON.stringify(body)).length > MAX_BODY_BYTES) body.history.shift();
  return body;
}

/** A conversation id: crypto.randomUUID where there is one (secure contexts), else a v4 UUID from getRandomValues. */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** A piece of an answer: plain text, bold text, or a link to one of our course pages. */
export type Segment = { text: string } | { bold: string } | { code: string; label: string };

// Only `[label](/course/CODE)` (the form the system prompt asks for) and `**bold**`. Anything else stays literal text:
// an injected `[x](https://evil/?d=…)` or `![](…)` never becomes a link or a request (SEC-06), and no HTML is parsed.
const MARKUP = /\[([^\]\n]{1,200})\]\(\/course\/([0-9A-Z]{5})\)|\*\*([^*\n]{1,500})\*\*/g;

/** The model's text as segments the panel renders as React text nodes (never as HTML). */
export function segments(text: string): Segment[] {
  const out: Segment[] = [];
  let at = 0;
  for (const m of text.matchAll(MARKUP)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push(m[2] ? { code: m[2], label: m[1] } : { bold: m[3] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** Which message a failure shows: an HTTP error before the stream (status and `code`), or an SSE `error` event's `code`. */
export type Problem = "quota" | "budget" | "busy" | "signedOut" | "off" | "tooLong" | "failed";
export function problem(status: number, code: unknown): Problem {
  if (status === 413) return "tooLong";
  if (code === "assistant_quota_exceeded") return "quota";
  if (code === "assistant_budget_exhausted") return "budget";
  if (code === "assistant_busy" || status === 429) return "busy";
  if (status === 401 || code === "auth_required") return "signedOut";
  if (code === "assistant_not_configured" || code === "assistant_misconfigured") return "off";
  return "failed";
}

/** What a tool step shows ("Reading your plan"…): the tool's group, worded by the panel in the page's language. */
export type Step = "search" | "courses" | "readPlan" | "check" | "write" | "approval" | "other";
const STEPS: Record<string, Step> = {
  search_courses: "search",
  recommend_courses: "search",
  get_courses: "courses",
  get_dataset_info: "courses",
  get_me: "readPlan",
  get_plan: "readPlan",
  export_plan: "readPlan",
  list_templates: "readPlan",
  get_shared_plan: "readPlan",
  list_approvals: "readPlan",
  validate_plan: "check",
  make_plan_link: "check",
  parse_study_planner_text: "check",
  create_plan: "write",
  edit_plan: "write",
  restore_plan_version: "write",
  update_me: "write",
  set_sharing: "write", // it only closes a plan (ADR-017): nothing to approve
  delete_plan: "approval",
};
export const toolStep = (name: string): Step => (Object.hasOwn(STEPS, name) ? STEPS[name] : "other");

/** Tools that change an account plan the planner may have open: after one succeeds, the planner reloads it. */
export const PLAN_WRITES = new Set(["edit_plan", "restore_plan_version", "set_sharing", "delete_plan", "create_plan", "update_me"]);

/**
 * "Assistant changed… · Undo" (AGT-08): the version to restore, or null when there is nothing to undo. `before`: the
 * plan's version when the turn started; `history`: get_plan(history=true)'s list, newest first. Undo goes back past the
 * assistant's newest run of versions made after `before` only: a change by anyone else in between ends the run, so
 * Undo never takes back the student's own edit. A request filed for approval makes no version, so no Undo.
 */
export function undoTarget(before: number, history: unknown): number | null {
  if (!Array.isArray(history)) return null;
  let oldest: number | null = null;
  for (const h of history as { version?: unknown; actor_kind?: unknown }[]) {
    if (!Number.isInteger(h?.version) || (h.version as number) <= before || h.actor_kind !== "assistant") break;
    oldest = h.version as number;
  }
  return oldest === null ? null : oldest - 1;
}
