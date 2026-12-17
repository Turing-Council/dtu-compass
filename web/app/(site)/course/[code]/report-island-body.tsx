"use client";

import { useEffect, useId, useRef, useState } from "react";
import { FIELD, fill } from "@/app/(site)/plan/shared";
import { ConfirmCheck } from "@/components/motion/confirm-check";
import { ProgressButton } from "@/components/motion/progress-button";
import { buttonVariants } from "@/components/ui/button-variants";
import type { Dict } from "@/lib/i18n";
import { KINDS, type Kind, MAX_NOTE_BYTES, noteBytes } from "@/lib/report";
import { reportIssue } from "./report-actions";

type Strings = Dict["course"]["report"];

/**
 * "Report a data issue" (FDB-01, no login): a disclosure with what is wrong (schedule, prerequisites, grades, other),
 * an optional note (4 KB, with a counter) and a honeypot field people never see. Only the course code, the kind and the
 * note are sent (FDB-04): nothing from the URL, the plan or localStorage ever reaches this form.
 */
export default function ReportIslandBody({ code, s }: { code: string; s: Strings }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);
  const [note, setNote] = useState("");
  const [trap, setTrap] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ text: string; field: "kind" | "note" | null } | null>(null);
  const [thanks, setThanks] = useState(false);
  const [sent, setSent] = useState(false); // T16: the submit button shows "Sent" with a check for a moment before the form closes
  const [pop, setPop] = useState(false); // the form grows out of its toggle when opened by a pointer, not by keyboard (T17)
  const toggle = useRef<HTMLButtonElement>(null);
  const firstKind = useRef<HTMLInputElement>(null);
  const noteField = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const bytes = noteBytes(note);
  const over = bytes - MAX_NOTE_BYTES;

  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => {
      setSent(false);
      setKind(null);
      setNote("");
      setOpen(false);
      setThanks(true);
      // The form is gone: keep keyboard focus nearby, unless the user has already moved it elsewhere.
      const at = document.activeElement;
      if (!at || at === document.body || form.current?.contains(at)) toggle.current?.focus();
    }, 900);
    return () => clearTimeout(timer);
  }, [sent]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending || sent) return;
    if (!kind) {
      setError({ text: s.needKind, field: "kind" });
      return firstKind.current?.focus();
    }
    if (over > 0) {
      setError({ text: s.tooLong, field: "note" });
      return noteField.current?.focus();
    }
    setError(null);
    setPending(true);
    const res = await reportIssue({ code, kind, note, hp_field: trap }).catch(() => ({ ok: false as const, error: "unavailable" as const, retryAfter: undefined }));
    setPending(false);
    if (res.ok) return setSent(true); // closes after the button's check (effect above)
    const text = res.error === "limited" ? (res.retryAfter ? fill(s.limitedAfter, { n: Math.ceil(res.retryAfter / 60) }) : s.limited) : res.error === "invalid" ? s.invalid : s.unavailable;
    setError({ text, field: null });
  }

  return (
    <div className="mt-6 flex flex-col gap-3 border-t pt-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-caption font-normal text-muted-foreground">{s.prompt}</p>
        <button
          ref={toggle}
          type="button"
          className={`${buttonVariants({ variant: "secondary" })} max-md:min-h-11`}
          aria-expanded={open}
          aria-controls={id}
          onClick={(e) => {
            setPop(e.detail > 0); // detail 0: Enter/Space (keyboard-opened UI doesn't animate)
            setOpen(!open);
            setThanks(false);
          }}
        >
          {s.open}
        </button>
        {/* T1: the morph ends here: the check is already drawn (it pulsed in the button), the text says it. */}
        <span aria-live="polite" data-done={thanks ? "still" : undefined} className="confirm-host inline-flex items-center gap-1.5 text-caption font-medium empty:hidden">
          {thanks && (
            <>
              <ConfirmCheck />
              {s.thanks}
            </>
          )}
        </span>
      </div>
      {open && (
        <form
          ref={form}
          id={id}
          onSubmit={submit}
          noValidate
          className={`relative flex max-w-2xl flex-col gap-5 rounded-md border p-4 ${pop ? "origin-top-left animate-in fade-in-0 zoom-in-95 duration-150" : ""}`}
        >
          <fieldset className="flex flex-col gap-2" aria-describedby={error?.field === "kind" ? `${id}-err` : undefined}>
            <legend className="label-mono mb-1 text-muted-foreground">{s.kind}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {KINDS.map((k, i) => (
                <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-input px-3 py-2 text-caption font-medium has-checked:border-primary has-checked:bg-accent">
                  <input
                    ref={i === 0 ? firstKind : undefined}
                    type="radio"
                    name={`kind-${id}`}
                    value={k}
                    checked={kind === k}
                    onChange={() => {
                      setKind(k);
                      setError(null);
                    }}
                    className="size-4 shrink-0 accent-primary"
                  />
                  {s.kinds[k]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-note`} className="label-mono text-muted-foreground">
              {s.note}
            </label>
            <textarea
              id={`${id}-note`}
              ref={noteField}
              value={note}
              rows={4}
              onChange={(e) => {
                setNote(e.target.value);
                if (error?.field === "note") setError(null);
              }}
              aria-describedby={`${id}-hint ${id}-count${error?.field === "note" ? ` ${id}-err` : ""}`}
              aria-invalid={error?.field === "note" || over > 0}
              className={`${FIELD} h-auto min-h-28 resize-y py-2 aria-invalid:border-destructive`}
            />
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-caption font-normal text-muted-foreground">
              <span id={`${id}-hint`}>{s.noteHint}</span>
              <span id={`${id}-count`} className={`label-mono tabular-nums ${over > 0 ? "font-medium text-foreground underline" : ""}`}>
                {fill(s.count, { n: bytes.toLocaleString(), max: MAX_NOTE_BYTES.toLocaleString() })}
              </span>
            </div>
          </div>
          {/* Honeypot: people never see or reach it; a bot that fills in every field gives itself away (SEC-03). */}
          <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>
              {s.trap}
              <input type="text" name="hp_field" value={trap} onChange={(e) => setTrap(e.target.value)} tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          <p className="text-caption font-normal text-muted-foreground">{s.privacy}</p>
          {error && (
            <p id={`${id}-err`} role="alert" className="border-l-2 border-destructive pl-3 text-caption font-medium">
              {error.text}
            </p>
          )}
          <div>
            {/* T16: the pill flattens into an indeterminate bar while the report is sent, then grows back with a check. */}
            <ProgressButton type="submit" pending={pending} done={sent} pendingLabel={s.sending} doneLabel={s.sent} className="h-11 px-5 text-body">
              {s.send}
            </ProgressButton>
          </div>
        </form>
      )}
    </div>
  );
}
