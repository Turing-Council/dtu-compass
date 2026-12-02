"use client";

import { useEffect, useId, useRef, useState } from "react";
import { PLAN_WRITES, type Problem, problem, segments, sseParser, trimHistory, type Turn } from "@/lib/assistant";
import type { AssistantProps } from "./assistant-launcher";

type Note = Problem | "stopped";
type Msg = Turn & { note?: Note };

const CODE = /^[0-9A-Z]{5}$/; // the api's course_code pattern
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BTN = "inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-input px-3 text-caption font-medium hover:bg-accent disabled:pointer-events-none disabled:opacity-50";

/** The model's text as React text: only internal course links and bold (lib/assistant.ts segments), never HTML. */
function Answer({ text, prefix }: { text: string; prefix: string }) {
  return segments(text).map((g, i) =>
    "code" in g ? (
      <a key={i} href={`${prefix}/course/${g.code}`} className="text-link underline">
        {g.label}
      </a>
    ) : "bold" in g ? (
      <strong key={i} className="font-semibold">
        {g.bold}
      </strong>
    ) : (
      g.text
    ),
  );
}

/**
 * The assistant panel (AGT-06, 02-architecture §6): a labelled region, not modal, so the page stays usable beside it.
 * The answer streams in as it comes; screen readers hear it once, whole, when it is done (and each tool step), not
 * one announcement per token. The conversation lives only in this component's state (PRIV-05); each message sends the
 * newest earlier turns that fit the api's 10,000-character limit.
 */
export default function AssistantPanel({ s, locale, open, onClose, courseCode, planId, onEvent }: AssistantProps & { open: boolean; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState<string | null>(null);
  const [said, setSaid] = useState(""); // the live region
  const [conversation] = useState(() => crypto.randomUUID());
  const ctrl = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const events = useRef(onEvent); // a turn outlives renders: it reports to the page's newest handler
  const title = useId();
  const prefix = locale === "da" ? "/da" : "";

  useEffect(() => {
    events.current = onEvent;
  });
  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight }); // newer browsers return a promise: not a cleanup
  }, [msgs, activity]);
  useEffect(() => () => ctrl.current?.abort(), []); // leaving the page stops the answer

  async function send() {
    const content = draft.trim();
    if (!content || busy) return;
    const history = trimHistory(msgs.filter((m) => m.content));
    setMsgs((m) => [...m, { role: "user", content }, { role: "assistant", content: "" }]);
    setDraft("");
    setBusy(true);
    setSaid(s.thinking);
    events.current?.({ type: "start" });
    const c = new AbortController();
    ctrl.current = c;
    let answer = "";
    let note: Note | undefined;
    const show = () => setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: answer, note }]);
    try {
      const body = {
        content,
        history,
        ...(courseCode && CODE.test(courseCode) ? { course_code: courseCode } : {}),
        ...(planId && UUID.test(planId) ? { plan_id: planId } : {}),
      };
      const r = await fetch(`/api/assistant/${conversation}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: c.signal });
      if (!r.ok || !r.body) {
        note = problem(r.status, ((await r.json().catch(() => null)) as { code?: unknown } | null)?.code);
        return;
      }
      const feed = sseParser();
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let done = false;
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        for (const e of feed(chunk.value)) {
          const d = (e.data ?? {}) as Record<string, unknown>;
          const name = String(d.name ?? "").slice(0, 60);
          if (e.event === "delta" && typeof d.text === "string") {
            answer += d.text;
            setActivity(null);
            show();
          } else if (e.event === "tool_call") {
            const step = s.tool.replace("{name}", name);
            setActivity(step);
            setSaid(step);
          } else if (e.event === "tool_result" && d.ok === true && PLAN_WRITES.has(name)) {
            events.current?.({ type: "write", name });
          } else if (e.event === "error") {
            note = problem(200, d.code);
          } else if (e.event === "done") {
            done = true;
          }
        }
      }
      if (!done && !note) note = "failed"; // the stream broke off
    } catch {
      note = c.signal.aborted ? "stopped" : "failed";
    } finally {
      show();
      ctrl.current = null;
      setBusy(false);
      setActivity(null);
      const heard = segments(answer).map((g) => ("code" in g ? g.label : "bold" in g ? g.bold : g.text)).join(""); // as shown, not markdown
      setSaid([heard, note && s[note]].filter(Boolean).join(" "));
    }
  }

  return (
    <section
      id="assistant-panel"
      aria-labelledby={title}
      hidden={!open}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
      className="fixed inset-x-4 bottom-18 z-40 flex max-h-[min(36rem,75vh)] flex-col rounded-lg border bg-card text-card-foreground shadow-xl sm:left-auto sm:w-[26rem]"
    >
      <header className="flex items-start gap-3 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 id={title} className="text-body font-semibold">
            {s.title}
          </h2>
          <p className="text-caption font-normal text-muted-foreground">{s.lead}</p>
        </div>
        <button type="button" className={BTN} onClick={onClose}>
          {s.close}
        </button>
      </header>
      <ol ref={list} aria-busy={busy} className="flex min-h-24 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
        {msgs.map((m, i) => (
          <li key={i} className={m.role === "user" ? "self-end rounded-lg bg-accent px-3 py-2" : ""}>
            <span className="sr-only">{m.role === "user" ? s.you : s.bot}: </span>
            <p className="whitespace-pre-wrap break-words">{m.role === "user" ? m.content : <Answer text={m.content} prefix={prefix} />}</p>
            {m.note && (
              <p className="mt-1 text-caption font-normal text-muted-foreground">
                {s[m.note]}{" "}
                {m.note === "signedOut" && (
                  <a href={`/api/auth/login?return_to=${encodeURIComponent(location.pathname)}`} className="text-link underline">
                    {s.signIn}
                  </a>
                )}
              </p>
            )}
          </li>
        ))}
        {busy && <li className="text-caption font-normal text-muted-foreground">{activity ?? s.thinking}</li>}
      </ol>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      <form
        className="flex items-end gap-2 border-t px-4 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label className="sr-only" htmlFor={`${title}-q`}>
          {s.label}
        </label>
        <textarea
          id={`${title}-q`}
          ref={box}
          rows={2}
          maxLength={4000}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
          className="min-h-11 w-full min-w-0 flex-1 resize-none rounded-md border border-input bg-card px-3 py-2 text-body focus-visible:border-ring"
        />
        {busy ? (
          <button type="button" className={`${BTN} h-11`} onClick={() => ctrl.current?.abort()}>
            {s.stop}
          </button>
        ) : (
          <button type="submit" className={`${BTN} h-11`} disabled={!draft.trim()}>
            {s.send}
          </button>
        )}
      </form>
    </section>
  );
}
