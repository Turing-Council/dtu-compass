"use client";

import { LoaderCircleIcon, XIcon } from "lucide-react";
import { memo, type PointerEvent, useEffect, useId, useRef, useState } from "react";
import { ApprovalCard } from "@/components/approval-card";
import { CourseLinkRow } from "@/components/course-link-row";
import { Signal } from "@/components/signal";
import { buttonVariants } from "@/components/ui/button-variants";
import { useBackCloses } from "@/components/ui/use-back-closes";
import type { components } from "@/lib/api/schema";
import { type Approval, onAnswered } from "@/lib/approval";
import { courseLine, namedCourses, newId, PLAN_WRITES, plainText, type Problem, problem, requestBody, segments, sseParser, toolStep, type Turn } from "@/lib/assistant";
import { callTool, readTool, signInUrl } from "@/lib/call-tool";
import { fill } from "@/lib/format";
import type { MetricLimits } from "@/lib/levels";
import { tellHeader } from "@/lib/me";
import type { AssistantStrings, PanelProps } from "./assistant-launcher";
import { rubberBand } from "./motion/math";
import { REDUCED, useMedia, WIDE } from "./motion/use-media";

type Note = Problem | "stopped";
type Course = components["schemas"]["CourseOut"];
/** Under an answer: the courses it names, and what it asks your yes for. */
type Msg = Turn & { note?: Note; courses?: Course[]; requests?: Approval[] };

const CODE = /^[0-9A-Z]{5}$/; // the api's course_code pattern
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Reading = { top: number; atEnd: boolean };
/** Where the reader is after the list moved: only going up leaves its end, and within two lines of it they are there again. */
const whereNow = (el: Element, before: Reading): Reading => {
  const left = el.scrollHeight - el.scrollTop - el.clientHeight;
  return { top: el.scrollTop, atEnd: left < 2 || (el.scrollTop >= before.top && (before.atEnd || left < 48)) };
};
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)"; // --ease-out, for WAAPI
/** After these the question goes back into the field, to send it again. */
const AGAIN: ReadonlySet<Note | undefined> = new Set<Note>(["failed", "busy", "tooLong", "off"]);

// The limits behind "High" and "light" are the same for every answer: asked once.
let limits: Promise<MetricLimits[]> | undefined;
const getLimits = () =>
  (limits ??= readTool("/api/v1/get_dataset_info").then((r) => {
    if (!r.body) limits = undefined;
    return r.body?.metric_limits ?? [];
  }));

/**
 * The model's text as React text: only internal course links and bold (lib/assistant.ts segments), never HTML (SEC-06). A course
 * that has its own row under the answer is plain text here, so each is one link. Links open in a new tab, so following one keeps the
 * conversation (it lives only in this page). Memoised: while an answer streams, the earlier ones aren't parsed again.
 */
const Answer = memo(function Answer({ text, courses, prefix, newTab }: { text: string; courses?: Course[]; prefix: string; newTab: string }) {
  return segments(text).map((g, i) => {
    if ("bold" in g)
      return (
        <strong key={i} className="font-semibold">
          {g.bold}
        </strong>
      );
    if (!("code" in g)) return g.text;
    if (courses?.some((c) => c.code === g.code)) return g.label;
    return (
      <a key={i} href={`${prefix}/course/${g.code}`} target="_blank" rel="noopener" className="font-semibold text-link underline-offset-4 hover:underline">
        {g.label}
        <span className="sr-only"> ({newTab})</span>
      </a>
    );
  });
});

function CourseRows({ courses, s, locale, prefix }: { courses: Course[]; s: AssistantStrings; locale: "en" | "da"; prefix: string }) {
  const [known, setKnown] = useState<MetricLimits[]>([]);
  useEffect(() => {
    void getLimits().then(setKnown);
  }, []);
  return (
    <ul className="handoff flex flex-col gap-2.5">
      {courses.map((c) => (
        <li key={c.code}>
          <CourseLinkRow code={c.code} title={(locale === "da" ? c.title_da : null) ?? c.title_en ?? c.title_da ?? c.code} detail={courseLine(c, known, s.course, s.times, locale === "da" ? "da-DK" : "en")} href={`${prefix}/course/${c.code}`} newTab={s.newTab} />
        </li>
      ))}
    </ul>
  );
}

/**
 * The assistant (AGT-06, 02-architecture §6). On a computer a labelled region in the corner, not modal, so the page stays usable
 * beside it; below 1024 px a sheet, and the page behind it is dimmed and can't be used. The answer streams in as it comes; screen
 * readers hear it once, whole, when it is done (and each step), not one announcement per token. The live region sits outside the
 * panel, so an answer that is done after the panel was closed is heard too. The conversation lives only in this component's state
 * (PRIV-05); each message sends the newest earlier turns that fit the api's 10,000-character limit. What the assistant may not do
 * alone stands under its answer as the same request as on /approvals (AGT-08): one answer closes both.
 */
export default function AssistantPanel({ s, locale, open, onClose, courseCode, planId, onEvent }: PanelProps) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<string[]>(); // the ids still open on the server, after the last time it was asked
  // The live region; `n` flips a trailing no-break space so the same words twice are still announced twice.
  const [said, setSaid] = useState({ text: "", n: 0 });
  const conversation = useRef<string | null>(null); // made on the first message
  const ctrl = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const reading = useRef<Reading>({ top: 0, atEnd: true }); // at its end the newest text stays in view
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; t: number; dy: number; v: number } | null>(null);
  const events = useRef(onEvent); // a turn outlives renders: it reports to the page's newest handler
  const wide = useMedia(WIDE);
  const sheet = open && !wide;
  const title = useId();
  const prefix = locale === "da" ? "/da" : "";
  const last = msgs.at(-1);
  const signedOut = last?.note === "signedOut";
  const over = last?.note === "quota" || last?.note === "budget" ? last.note : null;

  useEffect(() => {
    events.current = onEvent;
  });
  useEffect(() => {
    // On a sheet the field would bring the keyboard up over the examples: the title first.
    if (open) (matchMedia(WIDE).matches && box.current ? box.current : heading.current)?.focus();
  }, [open]);
  useEffect(() => {
    if (signedOut) heading.current?.focus(); // the field is gone
  }, [signedOut]);
  // The list follows a new answer, and a window that gets lower (a phone's keyboard), only while the reader is at its end.
  const follow = () => {
    const el = list.current;
    if (!el) return;
    reading.current = whereNow(el, reading.current); // the event of the last move may still be on its way
    if (!reading.current.atEnd) return;
    el.scrollTo({ top: el.scrollHeight });
    reading.current.top = el.scrollTop;
  };
  useEffect(() => {
    if (msgs.length) follow();
  }, [msgs, activity]);
  const talking = msgs.length > 0;
  useEffect(() => {
    if (!talking || !list.current) return;
    const size = new ResizeObserver(follow);
    size.observe(list.current);
    return () => size.disconnect();
  }, [talking]);
  useEffect(() => () => ctrl.current?.abort(), []); // leaving the page stops the answer
  // A yes given here or on another card: the plan the page shows may be gone.
  useEffect(() => onAnswered((e) => (e.outcome === "deleted" || e.outcome === "applied") && events.current?.({ type: "write", name: "decide_approval" })), []);
  // A sheet is the only thing on the page: the rest can't be reached or scrolled. Messages and windows (portals) still can.
  useEffect(() => {
    if (!sheet) return;
    const rest = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el.id !== "assistant-dock" && !el.inert && !el.hasAttribute("data-base-ui-portal"));
    rest.forEach((el) => (el.inert = true));
    document.documentElement.style.overflow = "hidden";
    // The phone's keyboard covers the bottom of the window: the sheet stands on it.
    const el = panel.current;
    const view = window.visualViewport;
    const lift = () => el?.style.setProperty("--keyboard", `${view ? Math.max(0, Math.round(innerHeight - view.height - view.offsetTop)) : 0}px`);
    view?.addEventListener("resize", lift);
    view?.addEventListener("scroll", lift);
    return () => {
      rest.forEach((el) => (el.inert = false));
      document.documentElement.style.overflow = "";
      view?.removeEventListener("resize", lift);
      view?.removeEventListener("scroll", lift);
      el?.style.removeProperty("--keyboard");
    };
  }, [sheet]);
  useBackCloses(sheet, onClose);
  const announce = (text: string) => setSaid((x) => ({ text, n: x.n + 1 }));

  // Touch (T4): drag the header down to close; it follows the finger down, resists upwards (rubber band), and closes
  // past 96px or on a downward flick, else springs back. Mouse users have Close and Escape.
  const grab = (e: PointerEvent<HTMLElement>) => {
    if (wide || e.pointerType === "mouse" || (e.target as Element).closest("button, a")) return;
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

  /** The requests that wait: marks the shown ones that don't any more, and gives back the newest `fresh` not shown yet. */
  async function readRequests(fresh: number): Promise<Approval[]> {
    const { body } = await callTool("/api/v1/list_approvals");
    if (!body) return [];
    setWaiting(body.approvals.map((a) => a.approval_id));
    tellHeader({ waiting: body.approvals.length });
    const shown = new Set(msgs.flatMap((m) => m.requests ?? []).map((a) => a.approval_id));
    const mine = body.approvals.filter((a) => a.requested_by === "assistant" && !shown.has(a.approval_id)).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return mine.slice(0, fresh).reverse();
  }

  async function send(question: string) {
    const content = question.trim();
    if (!content || busy || over) return;
    // A question that got no answer is asked again in its own place, not a second time below.
    const before = AGAIN.has(last?.note) && !last?.content ? msgs.slice(0, -2) : msgs;
    const body = requestBody(
      content,
      before.filter((m) => m.content).map(({ role, content }) => ({ role, content })),
      { ...(courseCode && CODE.test(courseCode) ? { course_code: courseCode } : {}), ...(planId && UUID.test(planId) ? { plan_id: planId } : {}) },
    );
    let mine: Msg = { role: "assistant", content: "" };
    const show = (change: Partial<Msg>) => {
      mine = { ...mine, ...change };
      setMsgs([...before, { role: "user", content }, mine]);
    };
    reading.current = { top: 0, atEnd: true };
    show({});
    setDraft("");
    setBusy(true);
    setActivity(s.thinking);
    announce(s.thinking);
    box.current?.focus({ preventScroll: true }); // an example that was pressed is gone now
    events.current?.({ type: "start" });
    const c = new AbortController();
    ctrl.current = c;
    let note: Note | undefined;
    let asked = 0; // requests it filed for your yes
    let decided = false;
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
            setActivity(null);
            show({ content: mine.content + d.text });
          } else if (e.event === "tool_call") {
            const step = s.steps[toolStep(name)];
            setActivity(step);
            announce(step);
          } else if (e.event === "tool_result" && d.ok === true) {
            if (name === "delete_plan") asked += 1;
            if (name === "decide_approval") decided = true;
            if (PLAN_WRITES.has(name)) events.current?.({ type: "write", name });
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
      const codes = namedCourses(mine.content);
      const [requests, courses] = c.signal.aborted
        ? [[], null]
        : await Promise.all([
            asked || decided ? readRequests(asked) : [],
            codes.length ? readTool("/api/v1/get_courses", [...codes.map((x): [string, string] => ["codes", x]), ["detail", "stats"]]) : null,
          ]);
      show({ note, requests, courses: courses?.body?.courses });
      ctrl.current = null;
      setBusy(false);
      setActivity(null);
      if (AGAIN.has(note)) setDraft((now) => now || content);
      announce([plainText(mine.content), note && s[note]].filter(Boolean).join(" "));
    }
  }

  const examples = courseCode ? s.courseExamples.map((x) => fill(x, { code: courseCode })) : s.examples;
  return (
    <>
      {sheet && <div aria-hidden className="handoff fixed inset-0 z-50 bg-scrim" onClick={onClose} />}
      <section
        ref={panel}
        id="assistant-panel"
        role={sheet ? "dialog" : undefined}
        aria-modal={sheet || undefined}
        aria-labelledby={title}
        hidden={!open}
        onKeyDown={(e) => {
          // Not while an IME is composing, and not from a window that an answer opened.
          if (e.key === "Escape" && !e.nativeEvent.isComposing && e.currentTarget.contains(e.target as Node)) onClose();
        }}
        className="fixed inset-x-0 bottom-(--keyboard,0px) z-50 mx-auto flex h-160 max-h-[calc(var(--room)-clamp(0px,var(--room)-30rem,6rem))] [--room:calc(100dvh-var(--keyboard,0px))] w-full max-w-160 flex-col overflow-hidden rounded-t-2xl border-border-float bg-popover text-body text-popover-foreground shadow-high transition-[opacity,translate] duration-base not-lg:border-t starting:translate-y-4 starting:opacity-0 lg:right-6 lg:bottom-6 lg:left-auto lg:mx-0 lg:h-150 lg:max-h-[calc(100dvh-3rem)] lg:w-105 lg:rounded-2xl lg:border"
      >
        <header className="flex shrink-0 flex-col gap-1.5 pt-2 pr-2 pb-2 pl-4 not-lg:touch-none lg:pt-5 lg:pr-4 lg:pb-3 lg:pl-6" onPointerDown={grab} onPointerMove={pull} onPointerUp={release} onPointerCancel={release}>
          <span aria-hidden className="mx-auto h-1 w-9 shrink-0 rounded-xs bg-border-strong lg:hidden" />
          <div className="flex items-center gap-3">
            <h2 id={title} ref={heading} tabIndex={-1} className="flex-1 text-card-title outline-none">
              {s.title}
            </h2>
            <button type="button" aria-label={s.close} className={buttonVariants({ variant: "ghost", size: "icon" })} onClick={onClose}>
              <XIcon aria-hidden strokeWidth={1.75} />
            </button>
          </div>
        </header>
        <div ref={list} onScroll={(e) => (reading.current = whereNow(e.currentTarget, reading.current))} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 pt-3 pb-4 lg:px-6">
          {signedOut ? (
            <div className="flex flex-col items-start gap-4">
              <p>{s.signedOut}</p>
              <a href={signInUrl()} className={buttonVariants()}>
                {s.signIn}
              </a>
            </div>
          ) : msgs.length === 0 ? (
            <>
              <p>{s.lead}</p>
              <div className="flex flex-col items-start gap-2">
                <p className="text-small font-semibold text-muted-foreground">{s.try}</p>
                {examples.map((x) => (
                  <button key={x} type="button" className={`${buttonVariants({ variant: "secondary" })} h-auto! min-h-(--control-md) py-2 text-left whitespace-normal!`} onClick={() => void send(x)}>
                    {x}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <ol aria-busy={busy} className="flex flex-col gap-5">
              {msgs.map((m, i) =>
                m.role === "user" ? (
                  <li key={i} className="max-w-[88%] self-end rounded-xl bg-muted px-3.5 py-2.5">
                    <span className="sr-only">{s.you}: </span>
                    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.content}</p>
                  </li>
                ) : (
                  <li key={i} className="flex flex-col gap-2.5 empty:hidden">
                    {m.content && (
                      <>
                        <span className="sr-only">{s.bot}: </span>
                        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                          <Answer text={m.content} courses={m.courses} prefix={prefix} newTab={s.newTab} />
                        </p>
                      </>
                    )}
                    {!!m.courses?.length && <CourseRows courses={m.courses} s={s} locale={locale} prefix={prefix} />}
                    {m.requests?.map((a) => (
                      <ApprovalCard key={a.approval_id} a={a} gone={waiting && !waiting.includes(a.approval_id)} s={s.request} locale={locale} path={`${prefix}/approvals`} heading="h3" />
                    ))}
                    {busy && activity && m === last && (
                      <p className="flex items-center gap-2 text-detail text-muted-foreground">
                        <LoaderCircleIcon aria-hidden strokeWidth={1.75} className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
                        {activity}
                      </p>
                    )}
                    {m.note === "stopped" && <p className="text-detail text-muted-foreground">{s.stopped}</p>}
                    {AGAIN.has(m.note) && m.note && (
                      <p className="flex items-start gap-2 text-detail">
                        <span className="flex h-5 shrink-0 items-center">
                          <Signal kind="problem" size="sm" />
                        </span>
                        {s[m.note]}
                      </p>
                    )}
                  </li>
                ),
              )}
            </ol>
          )}
        </div>
        {!signedOut && (
          <form
            className="flex shrink-0 flex-col gap-2 border-t px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:px-6 lg:pb-4"
            onSubmit={(e) => {
              e.preventDefault();
              void send(draft);
            }}
          >
            <div className={`flex items-end gap-2 rounded-lg border border-input p-1.5 pl-3.5 transition-colors focus-within:border-primary focus-within:ring-3 focus-within:ring-ring-halo ${over ? "bg-muted" : "bg-field"}`}>
              {/* Read-only, not disabled, when today's questions are used: it keeps the focus and says why. */}
              <textarea
                ref={box}
                rows={1}
                maxLength={4000}
                aria-label={s.label}
                aria-describedby={`${title}-note`}
                readOnly={!!over}
                placeholder={over ? s.back[over] : s.placeholder}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send(draft);
                  }
                }}
                className="field-sizing-content max-h-32 min-w-0 flex-1 resize-none self-center bg-transparent py-1 text-control outline-none placeholder:text-muted-foreground"
              />
              {/* One button that turns into Stop while an answer comes. aria-disabled, not disabled: when an answer ends the focused
                  Stop becomes an empty Send and must keep focus; send() ignores an empty question. */}
              <button
                type={busy ? "button" : "submit"}
                aria-disabled={(!busy && (!draft.trim() || !!over)) || undefined}
                onClick={busy ? () => ctrl.current?.abort() : undefined}
                className={`${buttonVariants({ variant: busy ? "secondary" : "default" })} aria-disabled:cursor-not-allowed aria-disabled:border-muted aria-disabled:bg-muted aria-disabled:text-muted-foreground`}
              >
                {busy ? s.stop : s.send}
              </button>
            </div>
            <p id={`${title}-note`} className="text-small text-muted-foreground">
              {over ? s[over] : s.note}
            </p>
          </form>
        )}
      </section>
      <p aria-live="polite" className="sr-only">
        {said.text}
        {said.n % 2 ? "\u00a0" : ""}
      </p>
    </>
  );
}
