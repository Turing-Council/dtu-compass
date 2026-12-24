"use client";

import { MessageSquareIcon } from "lucide-react";
import { type ComponentType, useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { buttonVariants } from "@/components/ui/button-variants";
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
export type PanelProps = AssistantProps & { open: boolean; onClose: () => void };
type PanelType = ComponentType<PanelProps>;

/**
 * The built-in assistant (AGT-06) for a signed-in student, when the api has it on: `/api/auth/me` says both, and that
 * answer is shared with the header (lib/me.ts), so this costs no request of its own. Otherwise it renders nothing.
 * A dark button in the bottom right corner, last in reading order, put in <body> so no ancestor can pin it. Its place, above the
 * tab bar, the compare bar and a short message, and the room the page keeps for it are in globals.css (#assistant-dock). The
 * panel's code loads on the button's first hover, focus or click, so no route's first-load JS grows (PERF-03); until it is there
 * the button says so. The panel then stays mounted, hidden when closed, so the conversation lasts as long as the page and is never
 * stored (PRIV-05).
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
  // A failed download (offline, a new deploy) closes it again; the next hover, focus or click retries.
  const load = () => void import("./assistant-panel").then((m) => setPanel(() => m.default), () => setOpen(false));
  const close = () => {
    flushSync(() => setOpen(false)); // the button is back: focus returns to it
    button.current?.focus();
  };
  const warming = open && !Panel;
  return createPortal(
    <div id="assistant-dock">
      {/* Until its code is here the panel is an empty placeholder, so aria-controls always names an element. */}
      {Panel ? <Panel {...props} open={open} onClose={close} /> : <div id="assistant-panel" hidden />}
      {/* While its code loads the button stays, focused and busy; Escape cancels. The panel then covers it. */}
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
        className={`${buttonVariants({ variant: "dark", size: "lg" })} fixed right-4 z-40 shadow-mid transition-[bottom,opacity,scale] duration-base lg:right-6`}
      >
        <MessageSquareIcon aria-hidden strokeWidth={1.75} />
        {warming ? props.s.warming : props.s.open}
      </button>
    </div>,
    document.body,
  );
}
