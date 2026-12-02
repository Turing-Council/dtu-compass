// The assistant panel's logic (AGT-06, AGT-08, PRIV-05, SEC-06; 02-architecture §6), framework-free so node:test
// loads it: the SSE parser, history trimming, the safe renderer's segments, error wording and the undo decision.

/** One server-sent event of POST /api/assistant/{conversation}/messages (backend/dtuca/api/assistant.py). */
export type SseEvent = { event: string; data: unknown };

/**
 * An incremental SSE parser: feed it decoded text as it arrives, it returns the events completed so far and keeps
 * the rest. An event whose data isn't JSON is dropped (the api only sends JSON).
 */
export function sseParser(): (chunk: string) => SseEvent[] {
  let buf = "";
  return (chunk) => {
    buf += chunk;
    const out: SseEvent[] = [];
    for (let end = buf.search(/\r?\n\r?\n/); end >= 0; end = buf.search(/\r?\n\r?\n/)) {
      const block = buf.slice(0, end);
      buf = buf.slice(end).replace(/^\r?\n\r?\n/, "");
      let event = "message";
      const data: string[] = [];
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      }
      if (!data.length) continue;
      try {
        out.push({ event, data: JSON.parse(data.join("\n")) });
      } catch {
        // not JSON: not one of ours
      }
    }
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
export type Problem = "quota" | "budget" | "busy" | "signedOut" | "off" | "failed";
export function problem(status: number, code: unknown): Problem {
  if (code === "assistant_quota_exceeded") return "quota";
  if (code === "assistant_budget_exhausted") return "budget";
  if (code === "assistant_busy" || status === 429) return "busy";
  if (status === 401 || code === "auth_required") return "signedOut";
  if (code === "assistant_not_configured" || code === "assistant_misconfigured") return "off";
  return "failed";
}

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
