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

/** The dock's surface: navy glass, opaque enough for text over any page (DESIGN.md), with an indigo glow. */
export const DOCK = "pointer-events-auto w-full rounded-lg border border-glow/40 bg-popover/90 text-popover-foreground shadow-[0_0_32px_-8px_var(--glow)] backdrop-blur-xl";

/** The assistant's orb; it pulses only while the panel's code is on its way (never under reduced motion). */
export function Orb({ pulse = false }: { pulse?: boolean }) {
  return (
    <span
      aria-hidden
      className={`size-5 shrink-0 rounded-full bg-[radial-gradient(circle_at_35%_35%,#fff,var(--glow)_45%,var(--accent-cse))] shadow-[0_0_14px_var(--glow)] ${pulse ? "animate-pulse motion-reduce:animate-none" : ""}`}
    />
  );
}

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
        className={`${DOCK} flex h-12 max-w-md items-center gap-3 rounded-full px-5 text-body transition-[transform,border-color] duration-150 ease-out hover:border-glow/70 active:scale-[0.98]`}
      >
        <Orb pulse={warming} />
        {warming ? props.s.warming : props.s.open}
      </button>
    </div>,
    document.body,
  );
}
