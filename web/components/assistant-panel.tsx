"use client";

import { ArrowUpIcon, SquareIcon } from "lucide-react";
import { memo, type PointerEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { newId, PLAN_WRITES, type Problem, problem, requestBody, segments, sseParser, toolStep, type Turn } from "@/lib/assistant";
import { DOCK, type PanelProps } from "./assistant-launcher";
import { IconSwap } from "./motion/icon-swap";
import { rubberBand } from "./motion/math";
import { REDUCED } from "./motion/use-media";

type Note = Problem | "stopped";
/** `tools`: the tools the assistant called for this answer, shown as a mono trace line (DESIGN.md). */
type Msg = Turn & { note?: Note; tools?: string[] };

const CODE = /^[0-9A-Z]{5}$/; // the api's course_code pattern
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BTN = "tactile-sm inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-border-strong bg-glass px-3.5 text-caption font-medium hover:bg-glass-hover disabled:pointer-events-none disabled:opacity-50";
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)"; // --ease-out, for WAAPI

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
 * On phones it covers most of the screen, so the page behind dims and a tap outside closes it (no focus trap).
 * The answer streams in as it comes; screen readers hear it once, whole, when it is done (and each tool step), not
 * one announcement per token. The live region sits outside the panel, so an answer still finishing after the panel
 * was closed is heard too. The conversation lives only in this component's state (PRIV-05); each message sends the
 * newest earlier turns that fit the api's 10,000-character limit.
 */
export default function AssistantPanel({ s, locale, open, onClose, from, courseCode, planId, onEvent }: PanelProps) {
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
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; t: number; dy: number; v: number } | null>(null);
  const events = useRef(onEvent); // a turn outlives renders: it reports to the page's newest handler
  const title = useId();
  const prefix = locale === "da" ? "/da" : "";

  useEffect(() => {
    events.current = onEvent;
  });
  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);
  // A pointer open grows the panel out of the dock button (T2); keyboard opens and every close are instant.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !from || !el || matchMedia(REDUCED).matches) return;
    const r = el.getBoundingClientRect();
    const transformOrigin = `${from.x + from.width / 2 - r.left}px ${from.bottom - r.top}px`;
    el.animate([{ opacity: 0, transform: "scale(0.96, 0.9)", transformOrigin }, { opacity: 1, transform: "none", transformOrigin }], { duration: 180, easing: EASE_OUT });
  }, [open, from]);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight }); // newer browsers return a promise: not a cleanup
  }, [msgs, activity]);
  useEffect(() => () => ctrl.current?.abort(), []); // leaving the page stops the answer
  const announce = (text: string) => setSaid((x) => ({ text, n: x.n + 1 }));

  // Touch (T4): drag the header down to close; it follows the finger down, resists upwards (rubber band), and closes
  // past 96px or on a downward flick, else springs back. Mouse users have Close and Escape.
  const grab = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse" || (e.target as Element).closest("button, a")) return;
    drag.current = { y: e.clientY, t: e.timeStamp, dy: 0, v: 0 };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is already gone (or a synthetic one) can't be captured; the drag still works over the header.
    }
  };
  const pull = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || !panel.current) return;
    const dy = e.clientY - d.y;
    d.v = (dy - d.dy) / Math.max(1, e.timeStamp - d.t); // px/ms
    d.t = e.timeStamp;
    d.dy = dy;
    panel.current.style.translate = `0 ${dy > 0 ? dy : rubberBand(dy, 24)}px`;
  };
  const release = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    const el = panel.current;
    drag.current = null;
    if (!d || !el) return;
    const at = el.style.translate;
    el.style.translate = "";
    const flick = d.dy > 16 && d.v > 0.5 && e.timeStamp - d.t < 100; // a finger that stopped before lifting isn't a flick
    if (e.type === "pointerup" && (d.dy > 96 || flick)) onClose();
    else if (at && !matchMedia(REDUCED).matches) el.animate([{ translate: at }, { translate: "0 0" }], { duration: 200, easing: EASE_OUT });
  };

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

  const last = msgs.length - 1;
  return (
    <>
      {/* Phones (T6): the panel covers most of the screen, so the page behind dims; a tap on it closes. Wider screens
          keep the page undimmed: there the panel is a side tool beside it. */}
      {open && <div aria-hidden className="handoff pointer-events-auto fixed inset-0 bg-background/50 sm:hidden" onClick={onClose} />}
      <section
        ref={panel}
        id="assistant-panel"
        aria-labelledby={title}
        hidden={!open}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !e.nativeEvent.isComposing) onClose(); // not while an IME is composing
        }}
        className={`${DOCK} relative flex max-h-[60vh] max-w-3xl flex-col sm:max-h-[min(36rem,75vh)]`}
      >
        <header className="relative flex touch-none items-start gap-3 border-b px-4 py-3" onPointerDown={grab} onPointerMove={pull} onPointerUp={release} onPointerCancel={release}>
          <span aria-hidden className="absolute top-1 left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-border-strong sm:hidden" />
          <div className="min-w-0 flex-1">
            <h2 id={title} className="text-body font-semibold">
              {s.title}
            </h2>
            <p className="text-caption font-normal text-muted-foreground">{s.lead}</p>
          </div>
          <button type="button" className={`${BTN} hit-pad`} onClick={onClose}>
            {s.close}
          </button>
        </header>
        <ol ref={list} aria-busy={busy} className="edge-fade-y flex min-h-24 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
          {msgs.map((m, i) => (
            <li key={i} className={m.role === "user" ? "max-w-[85%] self-end rounded-[12px] rounded-br-sm bg-accent-cse px-3 py-2 text-white" : "max-w-[92%] self-start rounded-[12px] rounded-bl-sm border bg-glass px-3 py-2"}>
              <span className="sr-only">{m.role === "user" ? s.you : s.bot}: </span>
              {m.role === "user" ? (
                <p className="whitespace-pre-wrap break-words">{m.content}</p>
              ) : m.content ? (
                // The streaming answer mounts with its first words and fades in over the skeleton's place (T15); tokens
                // then only append. Earlier answers don't fade again when the panel reopens.
                <p className={`${busy && i === last ? "handoff " : ""}whitespace-pre-wrap break-words`}>
                  <Answer text={m.content} prefix={prefix} newTab={s.newTab} />
                </p>
              ) : (
                busy &&
                i === last && (
                  <span aria-hidden className="flex w-64 max-w-full flex-col gap-2 py-1">
                    <span className="skeleton h-3 w-full" />
                    <span className="skeleton h-3 w-3/5" />
                  </span>
                )
              )}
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
          {/* While the skeleton shows, it says "thinking" (the live region still announces it); tool steps show as text. */}
          {busy && (activity || msgs[last]?.content) && <li className="text-caption font-normal text-muted-foreground">{activity ?? s.thinking}</li>}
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
            className="rounded-inner min-h-11 w-full min-w-0 flex-1 resize-none border [--pad:--spacing(3)] border-input bg-background px-3 py-2 text-body focus-visible:border-ring"
          />
          {/* One button that turns into Stop while an answer comes (T3). aria-disabled, not disabled: when an answer ends
              the focused Stop becomes an empty Send and must keep focus; send() ignores an empty draft. */}
          <button
            type={busy ? "button" : "submit"}
            className={`${BTN} group h-11 gap-1.5 aria-disabled:cursor-not-allowed aria-disabled:opacity-50`}
            aria-disabled={!busy && !draft.trim()}
            onClick={busy ? () => ctrl.current?.abort() : undefined}
          >
            <IconSwap
              on={busy}
              from={<ArrowUpIcon className="size-4 transition-[translate] group-active:-translate-y-0.5 motion-reduce:translate-none" />}
              to={<SquareIcon className="size-3 fill-current" />}
            />
            {busy ? s.stop : s.send}
          </button>
        </form>
      </section>
      <p aria-live="polite" className="sr-only">
        {said.text}
        {said.n % 2 ? "\u00a0" : ""}
      </p>
    </>
  );
}
