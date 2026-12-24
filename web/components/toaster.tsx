"use client";

import { Toast } from "@base-ui/react/toast";
import { Check } from "lucide-react";
import { useEffect, useRef } from "react";
import { Signal } from "@/components/signal";
import { type Message, showWith } from "@/components/toast";

type Data = { kind: Message["kind"] };
const manager = Toast.createToastManager<Data>();
/** What had the focus before it went to the message. */
let before: HTMLElement | null = null;
const MESSAGES = "data-messages";

/**
 * A message closes with its button, so the focus goes back to where it was, or to the page when that is gone. A moment
 * later: what the action puts the focus on itself keeps it.
 */
function giveBackFocus() {
  const to = before;
  setTimeout(() => {
    const now = document.activeElement;
    if (now && now !== document.body && !now.closest(`[${MESSAGES}]`)) return;
    (to?.isConnected && to.checkVisibility() ? to : document.getElementById("main"))?.focus({ preventScroll: true });
  }, 100);
}

function show(message: Message | null) {
  manager.close(); // one at a time
  if (!message) return;
  const action = message.kind === "done" ? message.action : undefined;
  const plain = typeof message.text === "string";
  const id = manager.add({
    title: message.text,
    data: { kind: message.kind },
    // Base UI hides an urgent message from screen readers and reads out a copy of its words: with a link in it that would be two.
    priority: message.kind === "problem" && plain ? "high" : "low",
    timeout: plain ? undefined : 20_000, // time to reach the link
    actionProps: action && {
      children: action.label,
      onClick: (e) => {
        if (e.detail > 1) return; // the second half of a double click on what brought the message, which came up under the pointer
        manager.close(id);
        action.onClick();
        giveBackFocus();
      },
    },
  });
}

/**
 * Shows what `toast()` says (toast.ts), one message at a time, for 6 seconds, longer while the pointer or the focus is on it.
 * One on each page, by its layout (toaster-island.tsx).
 *
 * Where the messages stand: on a computer at the bottom right, in line with the content; on a phone above the bottom bar, as
 * wide as the screen less 16 px on each side. Whatever is fixed to the bottom of the window (tab bar, compare bar) sets
 * its height as `--bottom-bar` on <html>, safe area included, and the message stands 16 px above it. `label` names the region.
 * While a message stands there, `--toast-room` on <html> is its height: the assistant's button moves up by it.
 */
export function Toaster({ label }: { label: string }) {
  // Runs after the effects of the provider inside, so it listens by then.
  useEffect(() => showWith(show), []);
  useEffect(() => {
    const note = ({ target }: FocusEvent) => {
      if (target instanceof HTMLElement && !target.closest(`[${MESSAGES}], [data-base-ui-focus-guard]`)) before = target;
    };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, []);
  return (
    <Toast.Provider toastManager={manager} timeout={6000} limit={1}>
      <Toast.Portal>
        <Toast.Viewport
          aria-label={label}
          data-messages=""
          className="fixed right-4 bottom-[var(--toast-bottom,calc(1rem+max(var(--bottom-bar,var(--tab-bar,0px)),env(safe-area-inset-bottom,0px))))] left-4 z-60 flex flex-col outline-none lg:right-[var(--toast-right,max(2rem,calc((100vw-var(--container-content))/2)))] lg:bottom-[max(1.5rem,calc(var(--bottom-bar,var(--tab-bar,0px))+1rem))] lg:left-auto lg:max-w-120"
        >
          <Messages />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function Messages() {
  const { toasts } = Toast.useToastManager<Data>();
  const root = useRef<HTMLDivElement>(null);
  const shown = toasts.some((t) => t.transitionStatus !== "ending");
  useEffect(() => {
    if (!shown) return;
    const page = document.documentElement.style;
    page.setProperty("--toast-room", `${(root.current?.offsetHeight ?? 0) + 16}px`);
    return () => void page.removeProperty("--toast-room");
  }, [shown, toasts]);
  return toasts.map((t) => (
    <Toast.Root
      key={t.id}
      ref={root}
      toast={t}
      swipeDirection={["down", "right"]}
      className="absolute right-0 bottom-0 w-full rounded-[0.625rem] border border-inverse-foreground/25 bg-inverse text-body text-inverse-foreground shadow-mid transition-[opacity,translate] duration-base data-ending-style:opacity-0 data-limited:opacity-0 data-starting-style:translate-y-2 data-starting-style:opacity-0 lg:w-max lg:max-w-120"
    >
      <Toast.Content className="flex items-center gap-3 px-4 py-3.5 lg:gap-5 lg:px-5">
        <span className="flex min-w-0 flex-1 items-start gap-2">
          <span className="flex h-5.5 shrink-0 items-center">
            {t.data?.kind === "problem" ? <Signal kind="problem" size="sm" className="bg-bad-on-inverse! text-white!" /> : <Check aria-hidden strokeWidth={1.75} className="size-5 text-good-on-inverse" />}
          </span>
          <Toast.Title render={<p />} className="min-w-0 [overflow-wrap:anywhere]" />
        </span>
        <Toast.Action className="hit-pad shrink-0 rounded-xs text-button underline-offset-4 hover:underline focus-visible:outline-inverse-foreground" />
      </Toast.Content>
    </Toast.Root>
  ));
}
