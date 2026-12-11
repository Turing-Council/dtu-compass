"use client";

import { type ComponentType, useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import type { Dict } from "@/lib/i18n";
import { getMe } from "@/lib/me";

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
type PanelType = ComponentType<AssistantProps & { open: boolean; onClose: () => void }>;

/** The dock's surface: floating chrome, so frosted and opaque enough for text over any page, with a plain drop shadow. */
export const DOCK = "pointer-events-auto w-full rounded-lg border border-border-strong bg-popover/90 text-popover-foreground shadow-[0_8px_24px_var(--focus-shadow)] backdrop-blur-xl";

/**
 * The built-in assistant (AGT-06) for a signed-in student, when the api has it on: `/api/auth/me` says both, and that
 * answer is shared with the header (lib/me.ts), so this costs no request of its own. Otherwise it renders nothing.
 * It is a dock centred at the bottom of the viewport (DESIGN.md), put in <body> so no glass ancestor (backdrop-filter
 * makes a containing block) can pin it; the page keeps its height free (globals.css, #assistant-dock). The panel's
 * code loads on the dock's first hover, focus or click, so no route's first-load JS grows (PERF-03); until it is
 * there the dock says it is warming up. The panel then stays mounted, hidden when closed, so the conversation lasts
 * as long as the page and is never stored (PRIV-05).
 */
export function AssistantLauncher(props: AssistantProps) {
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(false);
  const [Panel, setPanel] = useState<PanelType | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    void getMe().then((me) => setOn(!!me?.user && me.assistant === true));
  }, []);
  if (!on) return null;
  // A failed download (offline, a new deploy) closes the dock again; the next hover, focus or click retries.
  const load = () => void import("./assistant-panel").then((m) => setPanel(() => m.default), () => setOpen(false));
  const close = () => {
    flushSync(() => setOpen(false)); // the dock's button is back: focus returns to it
    button.current?.focus();
  };
  const warming = open && !Panel;
  return createPortal(
    <div id="assistant-dock" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-center px-4 pb-4">
      {/* Until its code is here the panel is an empty placeholder, so aria-controls always names an element. */}
      {Panel ? <Panel {...props} open={open} onClose={close} /> : <div id="assistant-panel" hidden />}
      {/* While warming up the button stays, focused and busy; Escape cancels. It hides once the panel shows. */}
      <button
        ref={button}
        type="button"
        hidden={open && !!Panel}
        aria-expanded={open}
        aria-controls="assistant-panel"
        aria-busy={warming}
        onPointerEnter={load}
        onFocus={load}
        onClick={() => {
          load();
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && warming) setOpen(false);
        }}
        className={`${DOCK} flex h-12 max-w-md items-center justify-center gap-3 rounded-full px-5 text-body transition-[transform,background-color] duration-150 ease-out hover:bg-popover active:scale-[0.98]`}
      >
        {warming ? props.s.warming : props.s.open}
      </button>
    </div>,
    document.body,
  );
}
