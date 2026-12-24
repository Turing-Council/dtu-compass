// What the page says after a press: "02451 added to Spring 2027 · Undo". Only the words are handed on here. The part that
// shows them (toaster.tsx, with its library) is a file of its own that comes after the page (PERF-03).

import type { ReactNode } from "react";

export type Message = { kind: "done"; text: string; action?: { label: string; onClick: () => void } } | { kind: "problem"; text: ReactNode };

let show: ((message: Message | null) => void) | null = null; // the <Toaster> of this page
let waiting: Message | null = null;
let last: Message | null = null;

/**
 * `done` may have an action ("Undo"), when it can be undone; `problem` says what went wrong and what to do, and never has
 * one: at most a link in its text (signed-out.tsx). A new message takes the place of the last one. Said before the `<Toaster>` is there, it waits for it.
 */
export function toast(message: Message) {
  last = message;
  if (show) show(message);
  else waiting = message;
}

/** Takes the message away: before something opens that it would lie on (a sheet on a phone). With `only`: not when another one came since. */
export function clearToast(only?: Message) {
  if (only && only !== last) return;
  waiting = null;
  show?.(null);
}

/** For `<Toaster>` only: from now on the messages go here. Null means: take the message away. Returns how to stop. */
export function showWith(shower: (message: Message | null) => void): () => void {
  show = shower;
  if (waiting) shower(waiting);
  waiting = null;
  return () => {
    if (show === shower) show = null;
  };
}
