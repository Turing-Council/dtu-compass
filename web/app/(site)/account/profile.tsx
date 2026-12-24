"use client";

import { Check } from "lucide-react";
import { useRef, useState } from "react";
import { Banner } from "@/components/banner";
import { useConfirm } from "@/components/motion/use-confirm";
import { SignedOut } from "@/components/signed-out";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { formOf, nameTooLong, type Profile, profileChanges, startTerms } from "@/lib/account";
import { callTool } from "@/lib/call-tool";
import { termLabel } from "@/lib/format";
import { tellHeader } from "@/lib/me";
import type { SelectOption } from "@/lib/select-options";
import type { AccountStrings } from "./parts";

/** Display name, programme and start semester (ACC-03). Only what changed is sent. */
export function ProfileForm({ saved, s, periods, lines }: { saved: Profile; s: AccountStrings; periods: Record<string, string>; lines: SelectOption[] }) {
  const [profile, setProfile] = useState(saved);
  const [form, setForm] = useState(() => formOf(saved));
  const [tried, setTried] = useState(false); // an error shows after the first try to save, and goes as soon as it is right
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<"failed" | "signedOut" | null>(null);
  const [done, confirm] = useConfirm(2000);
  const name = useRef<HTMLInputElement>(null);
  const [year] = useState(() => new Date().getFullYear());
  const tooLong = nameTooLong(form.name);
  const programmes = profile.programme && !lines.some((l) => l.value === profile.programme) ? [{ value: profile.programme, label: profile.programme }, ...lines] : lines;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setTried(true);
    if (tooLong) return name.current?.focus();
    setSaving(true);
    setFailed(null);
    const change = profileChanges(profile, form);
    let next = profile;
    let status = 200;
    // One after the other: each answer is the whole profile, so the last one has both changes.
    if (change.display_name !== null) {
      const r = await callTool("/api/v1/update_display_name", { display_name: change.display_name });
      if (r.body) next = r.body;
      if (r.body) tellHeader({ name: r.body.display_name_untrusted });
      status = r.body ? 200 : r.status;
    }
    if (status === 200 && change.me) {
      const r = await callTool("/api/v1/update_me", change.me);
      if (r.body) next = r.body;
      status = r.body ? 200 : r.status;
    }
    setSaving(false);
    setProfile(next);
    if (status !== 200) return setFailed(status === 401 ? "signedOut" : "failed"); // what was typed stays
    setTried(false);
    confirm();
  }

  return (
    <>
      {failed && <Banner role="alert" tone="problem" title={failed === "signedOut" ? <SignedOut s={s} /> : s.saveFailed} />}
      <form onSubmit={save} noValidate className="flex flex-col gap-5 rounded-xl border bg-card p-(--card-pad)">
        <Field ref={name} label={s.displayName} help={s.displayNameHelp} error={tried && tooLong ? s.nameTooLong : undefined} autoComplete="nickname" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <SelectField label={s.programme} placeholder={s.choose} closeLabel={s.close} options={programmes} value={form.programme || null} onValueChange={(programme) => setForm((f) => ({ ...f, programme }))} />
        <SelectField
          label={s.startTerm}
          placeholder={s.choose}
          closeLabel={s.close}
          options={startTerms(profile.start_term, year).map((t) => ({ value: t, label: termLabel(t, periods) }))}
          value={form.start || null}
          onValueChange={(start) => setForm((f) => ({ ...f, start }))}
        />
        <Button type="submit" loading={saving} icon={done ? <Check aria-hidden strokeWidth={1.75} /> : undefined} className="max-lg:h-(--control-lg) lg:self-start">
          {saving ? s.saving : done ? s.saved : s.save}
        </Button>
        <span role="status" className="sr-only">
          {saving ? s.saving : done ? s.saved : ""}
        </span>
      </form>
    </>
  );
}
