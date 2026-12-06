"use client";

import { memo, useEffect, useId, useRef, useState } from "react";
import { newId, PLAN_WRITES, type Problem, problem, requestBody, segments, sseParser, toolStep, type Turn } from "@/lib/assistant";
import { type AssistantProps, DOCK, Orb } from "./assistant-launcher";

type Note = Problem | "stopped";
/** `tools`: the tools the assistant called for this answer, shown as a mono trace line (DESIGN.md). */
type Msg = Turn & { note?: Note; tools?: string[] };

const CODE = /^[0-9A-Z]{5}$/; // the api's course_code pattern
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BTN = "inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-border-strong bg-glass px-3.5 text-caption font-medium hover:bg-glass-hover disabled:pointer-events-none disabled:opacity-50";

/**
 * The model's text as React text: only internal course links and bold (lib/assistant.ts segments), never HTML. Course
 * links open in a new tab, so following one keeps the conversation (it lives only in this page). Memoised: while an
 * answer streams, the earlier ones aren't parsed again.
 */
const Answer = memo(function Answer({ text, prefix, newTab }: { text: string; prefix: string; newTab: string }) {
  return segments(text).map((g, i) =>
    "code" in g ? (
      <a key={i} href={`${prefix}/course/${g.code}`} target="_blank" rel="noopener" className="text-link underline">
        {g.label}
        <span className="sr-only"> ({newTab})</span>
      </a>
    ) : "bold" in g ? (
      <strong key={i} className="font-semibold">
        {g.bold}
      </strong>
    ) : (
      g.text
    ),
  );
});

/**
 * The assistant panel (AGT-06, 02-architecture §6): a labelled region, not modal, so the page stays usable beside it.
 * The answer streams in as it comes; screen readers hear it once, whole, when it is done (and each tool step), not
 * one announcement per token. The live region sits outside the panel, so an answer still finishing after the panel
 * was closed is heard too. The conversation lives only in this component's state (PRIV-05); each message sends the
 * newest earlier turns that fit the api's 10,000-character limit.
 */
export default function AssistantPanel({ s, locale, open, onClose, courseCode, planId, onEvent }: AssistantProps & { open: boolean; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState<string | null>(null);
  // The live region; `n` flips a trailing no-break space so the same words twice are still announced twice.
  const [said, setSaid] = useState({ text: "", n: 0 });
  const conversation = useRef<string | null>(null); // made on the first message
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
  const announce = (text: string) => setSaid((x) => ({ text, n: x.n + 1 }));

  async function send() {
    const content = draft.trim();
    if (!content || busy) return;
    const body = requestBody(
      content,
      msgs.filter((m) => m.content).map(({ role, content }) => ({ role, content })),
      { ...(courseCode && CODE.test(courseCode) ? { course_code: courseCode } : {}), ...(planId && UUID.test(planId) ? { plan_id: planId } : {}) },
    );
    setMsgs((m) => [...m, { role: "user", content }, { role: "assistant", content: "" }]);
    setDraft("");
    setBusy(true);
    announce(s.thinking);
    events.current?.({ type: "start" });
    const c = new AbortController();
    ctrl.current = c;
    let answer = "";
    let note: Note | undefined;
    const tools: string[] = [];
    const show = () => setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: answer, note, tools: [...tools] }]);
    try {
      conversation.current ??= newId();
      const r = await fetch(`/api/assistant/${conversation.current}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: c.signal });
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
          const name = String(d.name ?? "");
          if (e.event === "delta" && typeof d.text === "string") {
            answer += d.text;
            setActivity(null);
            show();
          } else if (e.event === "tool_call") {
            if (name && !tools.includes(name)) tools.push(name);
            const step = s.steps[toolStep(name)];
            setActivity(step);
            announce(step);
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
      announce([heard, note && s[note]].filter(Boolean).join(" "));
    }
  }

  return (
    <>
      <section
        id="assistant-panel"
        aria-labelledby={title}
        hidden={!open}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.nativeEvent.isComposing) onClose(); // not while an IME is composing
        }}
        className={`${DOCK} flex max-h-[60vh] max-w-3xl flex-col sm:max-h-[min(36rem,75vh)]`}
      >
        <header className="flex items-start gap-3 border-b px-4 py-3">
          <Orb />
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
            <li key={i} className={m.role === "user" ? "max-w-[85%] self-end rounded-lg rounded-br-sm bg-accent-cse px-3 py-2 text-white" : "max-w-[92%] self-start rounded-lg rounded-bl-sm border bg-glass px-3 py-2"}>
              <span className="sr-only">{m.role === "user" ? s.you : s.bot}: </span>
              <p className="whitespace-pre-wrap break-words">{m.role === "user" ? m.content : <Answer text={m.content} prefix={prefix} newTab={s.newTab} />}</p>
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
              {!!m.tools?.length && (
                <p className="mt-2 border-t pt-2 font-mono text-label break-all text-muted-foreground">
                  <span className="label-mono">{s.tool}:</span> {m.tools.join(" · ")}
                </p>
              )}
            </li>
          ))}
          {busy && <li className="text-caption font-normal text-muted-foreground">{activity ?? s.thinking}</li>}
        </ol>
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
            className="min-h-11 w-full min-w-0 flex-1 resize-none rounded-md border border-input bg-background px-3 py-2 text-body focus-visible:border-ring"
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
      <p aria-live="polite" className="sr-only">
        {said.text}
        {said.n % 2 ? "\u00a0" : ""}
      </p>
    </>
  );
}
