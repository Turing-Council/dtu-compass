"use client";

import { Toast } from "@base-ui/react/toast";
import { Check } from "lucide-react";
import { useEffect, useRef } from "react";
import { Signal } from "@/components/signal";

type Data = { kind: "done" | "problem" };
const manager = Toast.createToastManager<Data>();
let ready = false; // is there a <Toaster> on the page?
let waiting: Message | null = null;

type Message = { kind: "done"; text: string; action?: { label: string; onClick: () => void } } | { kind: "problem"; text: string };

/**
 * A short message after something you did. `done` may have an action ("Undo"), when it can be undone; `problem` says what
 * went wrong and what to do, and never has one. It stays 6 seconds, longer while the pointer or the focus is on it. A new
 * message takes the place of the last one. Needs one `<Toaster>` on the page; a message from before it has loaded waits for it.
 */
export function toast(message: Message) {
  if (!ready) {
    waiting = message;
    return;
  }
  const action = message.kind === "done" ? message.action : undefined;
  manager.close(); // one at a time
  const id = manager.add({
    title: message.text,
    data: { kind: message.kind },
    priority: message.kind === "problem" ? "high" : "low",
    actionProps: action && {
      children: action.label,
      onClick: () => {
        manager.close(id);
        action.onClick();
      },
    },
  });
}

/** Takes the message away: before something opens that it would lie on (a sheet on a phone). */
export const clearToast = () => manager.close();

/**
 * Where the messages stand: on a computer at the bottom right, in line with the content; on a phone above the bottom bar, as
 * wide as the screen less 16 px on each side. Whatever is fixed to the bottom of the window (tab bar, compare bar) sets
 * its height as `--bottom-bar` on <html>, safe area included, and the message stands 16 px above it. `label` names the region.
 * While a message stands there, `--toast-room` on <html> is its height: the assistant's button moves up by it.
 */
export function Toaster({ label }: { label: string }) {
  // Runs after the effects of the provider inside, so it listens by then.
  useEffect(() => {
    ready = true;
    if (waiting) toast(waiting);
    waiting = null;
    return () => void (ready = false);
  }, []);
  return (
    <Toast.Provider toastManager={manager} timeout={6000} limit={1}>
      <Toast.Portal>
        <Toast.Viewport
          aria-label={label}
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
      className="absolute right-0 bottom-0 w-full rounded-[0.625rem] bg-inverse text-body text-inverse-foreground shadow-mid transition-[opacity,translate] duration-base data-ending-style:opacity-0 data-limited:opacity-0 data-starting-style:translate-y-2 data-starting-style:opacity-0 lg:w-max lg:max-w-120"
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
