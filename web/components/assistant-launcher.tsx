"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { Dict } from "@/lib/i18n";

export type AssistantStrings = Dict["assistant"];
/** What the panel tells the page: a turn started, or a tool that writes to an account plan succeeded. */
export type AssistantEvent = { type: "start" } | { type: "write"; name: string };
export type AssistantProps = {
  s: AssistantStrings;
  locale: "en" | "da";
  /** Page context for the system prompt: the course page's code, or the account plan open in the planner. */
  courseCode?: string;
  planId?: string;
  onEvent?: (e: AssistantEvent) => void;
};

const Panel = dynamic(() => import("./assistant-panel"), { ssr: false, loading: () => null });

/**
 * The built-in assistant (AGT-06) for a signed-in student, when the api has it on. It asks the api once, with an
 * empty message the api turns away before anything else runs (no model call, no quota): 422 means the assistant is
 * there for this student; 401 (signed out, or no web sign-in), 503 (not configured) or no answer hides it entirely.
 * The panel's code loads when it is first opened, so no route's first-load JS grows (PERF-03); it then stays mounted,
 * hidden when closed, so the conversation lasts as long as the page and is never stored (PRIV-05).
 */
export function AssistantLauncher(props: AssistantProps) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    fetch(`/api/assistant/${crypto.randomUUID()}/messages`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).then(
      (r) => setOn(r.status === 422),
      () => setOn(false),
    );
  }, []);
  if (!on) return null;
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="assistant-panel"
        onClick={() => {
          setLoaded(true);
          setOpen((o) => !o);
        }}
        className="fixed right-4 bottom-4 z-40 inline-flex h-11 items-center rounded-full bg-primary px-5 text-body font-medium text-primary-foreground shadow-lg transition-transform duration-150 ease-out hover:bg-primary/90 active:scale-[0.97]"
      >
        {props.s.open}
      </button>
      {loaded && <Panel {...props} open={open} onClose={close} />}
    </>
  );
}
