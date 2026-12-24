"use client";

import { type FormEvent, type RefObject, useId, useRef, useState } from "react";
import { reportIssue } from "@/app/(site)/course/[code]/report-actions";
import { Banner } from "@/components/banner";
import { Signal } from "@/components/signal";
import { Button } from "@/components/ui/button";
import { Window, WindowFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/input";
import { RadioRow } from "@/components/ui/radio-row";
import { countText, fill } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import { KINDS, type Kind, MAX_NOTE_BYTES, noteBytes } from "@/lib/report";

export type ReportStrings = Omit<Dict["coursePage"]["report"], "prompt">;
type Problem = "kind" | "note" | { title: string; text: string } | null;

/**
 * "Report a problem" (FDB-01, no login): what is wrong, a note you may leave out (4 KB, counted) and a hidden field that
 * only bots fill in. Only the course code, the kind and the note are sent (FDB-04): nothing from the address, the plan or
 * this browser's storage reaches this form. When it can't be sent, what you wrote stays.
 */
export default function ReportWindow({ open, onOpenChange, button, code, name, s, tag }: { open: boolean; onOpenChange: (open: boolean) => void; button: RefObject<HTMLButtonElement | null>; code: string; name: string; s: ReportStrings; tag: string }) {
  const [kind, setKind] = useState<Kind | null>(null);
  const [note, setNote] = useState("");
  const [trap, setTrap] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const [sent, setSent] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const bytes = noteBytes(note);
  const tooLong = bytes > MAX_NOTE_BYTES;
  const count = fill(s.count, { n: bytes.toLocaleString(tag), max: MAX_NOTE_BYTES.toLocaleString(tag) });

  // Opened again after a report was sent: a new, empty one.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && sent) {
      setSent(false);
      setKind(null);
      setNote("");
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sending) return;
    if (!kind) {
      setProblem("kind");
      return form.current?.querySelector<HTMLElement>("input[type=radio]")?.focus();
    }
    if (tooLong) {
      setProblem("note");
      return form.current?.querySelector<HTMLElement>("textarea")?.focus();
    }
    setProblem(null);
    setSending(true);
    const res = await reportIssue({ code, kind, note, hp_field: trap }).catch(() => ({ ok: false as const, error: "unavailable" as const, retryAfter: undefined }));
    setSending(false);
    if (res.ok) return setSent(true);
    if (res.error === "limited") setProblem({ title: s.limited, text: res.retryAfter ? countText(Math.ceil(res.retryAfter / 60), s.limitedAfter, tag) : s.limitedText });
    else if (res.error === "invalid") setProblem({ title: s.invalid, text: s.invalidText });
    else setProblem({ title: s.unavailable, text: s.unavailableText });
  }

  const frame = { open, onOpenChange, closeLabel: s.close, finalFocus: button };
  if (sent)
    return (
      // Another window than the form, so the focus goes to its title and it is read out.
      <Window key="sent" {...frame} title={s.thanks} text={fill(s.thanksText, { code })} footer={<WindowFooter><Button onClick={() => onOpenChange(false)}>{s.close}</Button></WindowFooter>}>
        {null}
      </Window>
    );
  return (
    <Window
      key="form"
      {...frame}
      title={s.open}
      text={`${code} ${name}`}
      footer={
        <WindowFooter cancel={s.cancel}>
          <Button type="submit" form={id} loading={sending}>
            {sending ? s.sending : s.send}
          </Button>
        </WindowFooter>
      }
    >
      <form ref={form} id={id} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <fieldset aria-describedby={problem === "kind" ? `${id}-kind` : undefined} className="flex flex-col gap-2">
          <legend className="mb-1.5 text-detail font-semibold">{s.kind}</legend>
          {KINDS.map((k) => (
            <RadioRow
              key={k}
              name={`${id}-kinds`}
              value={k}
              checked={kind === k}
              onChange={() => {
                setKind(k);
                setProblem(null);
              }}
              label={s.kinds[k]}
            />
          ))}
          <p id={`${id}-kind`} role="alert" className="flex items-center gap-1.5 text-detail text-bad-text empty:hidden">
            {problem === "kind" && (
              <>
                <Signal kind="problem" size="sm" />
                {s.needKind}
              </>
            )}
          </p>
        </fieldset>
        <Field
          kind="area"
          label={s.note}
          placeholder={s.placeholder}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            if (problem === "note") setProblem(null);
          }}
          help={count}
          error={tooLong || problem === "note" ? `${s.tooLong} ${count}` : undefined}
        />
        {/* People never see or reach this field; a bot that fills in every field gives itself away (SEC-03). */}
        <div aria-hidden className="absolute -left-[9999px] size-0 overflow-hidden">
          <label>
            {s.trap}
            <input type="text" name="hp_field" value={trap} onChange={(e) => setTrap(e.target.value)} tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        {problem && typeof problem === "object" && (
          <Banner tone="problem" role="alert" title={problem.title}>
            {problem.text}
          </Banner>
        )}
        <p className="text-small text-muted-foreground">{s.privacy}</p>
      </form>
    </Window>
  );
}
