"use client";

import { ArrowUpRight, Download, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { HoldButton } from "@/components/motion/hold-button";
import { SettingsRow } from "@/components/settings-row";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Checkbox } from "@/components/ui/checkbox";
import { Window, WindowFooter } from "@/components/ui/dialog";
import { TextLink } from "@/components/ui/text-link";
import type { components } from "@/lib/api/schema";
import type { Dict } from "@/lib/i18n";

type Strings = Dict["info"]["privacy"]["account"] & { holding: string; holdCancelled: string; pressAgain: string };
type Plan = components["schemas"]["PlanSummaryOut"];
type State = { accountUrl?: string; plans: Plan[] | null } | "out"; // plans null: get_me failed

/** The way back after signing in. */
const signInUrl = (extra = "") => `/api/auth/login?${extra}return_to=${encodeURIComponent(`${location.pathname}#your-account`)}`;

/**
 * Download my data and delete my account (ACC-04). Web-only (02-architecture §5.3): /api/account/* takes only the session
 * cookie, so no agent or the assistant can reach it. Signed out it is one link that signs in and comes back. The council
 * account and what other assistants may do live in Keycloak, linked from here.
 */
export default function AccountIslandBody({ s }: { s: Strings }) {
  const [state, setState] = useState<State>();

  useEffect(() => {
    (async () => {
      const r = await fetch("/api/auth/me", { cache: "no-store" });
      if (!r.ok) return; // this api has no web sign-in
      const me = (await r.json()) as { user: unknown; account_url?: string };
      if (!me.user) return setState("out");
      // Without the list nobody can choose which shared plans to keep: then nothing can be deleted, never "no plans".
      const plans = await fetch("/api/v1/get_me", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
        .then(async (r) => (r.ok ? ((await r.json()) as { plans: Plan[] }).plans : null))
        .catch(() => null);
      setState({ accountUrl: me.account_url, plans });
    })().catch(() => {});
  }, []);

  if (!state) return null;
  if (state === "out")
    return (
      <TextLink href={signInUrl()} prefetch={false} className="-mt-2 self-start">
        {s.signIn}
      </TextLink>
    );
  return (
    <div className="flex flex-col border-t print:hidden">
      <SettingsRow title={s.exportTitle} text={s.exportText}>
        <a href="/api/account/export" download className={buttonVariants({ variant: "secondary" })}>
          <Download aria-hidden strokeWidth={1.75} />
          {s.exportButton}
        </a>
      </SettingsRow>
      <SettingsRow title={s.deleteTitle} text={s.deleteRowText}>
        <DeleteAccount s={s} plans={state.plans} />
      </SettingsRow>
      {state.accountUrl && (
        <SettingsRow inline title={s.councilTitle} text={s.councilText}>
          <TextLink href={state.accountUrl} target="_blank" rel="noopener" endIcon={<ArrowUpRight aria-hidden strokeWidth={1.75} className="size-4!" />}>
            {s.councilLink}
            <span className="sr-only"> ({s.newTab})</span>
          </TextLink>
        </SettingsRow>
      )}
    </div>
  );
}

/**
 * The window that deletes the account. It asks, per public or link-only plan, whether to keep it online without the owner's
 * name (default: delete), needs the box ticked and then the button held (T12), and needs a recent sign-in: on
 * `reauth_required` it offers a fresh one, back to this section.
 */
function DeleteAccount({ s, plans }: { s: Strings; plans: Plan[] | null }) {
  const [keep, setKeep] = useState<ReadonlySet<string>>(new Set());
  const [sure, setSure] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"reauth" | "failed" | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const shared = plans?.filter((p) => p.visibility !== "private") ?? [];

  async function remove() {
    if (pending || !sure) return;
    setPending(true);
    setError(null);
    const r = await fetch("/api/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ anonymise_plan_ids: [...keep] }),
    }).catch(() => null);
    if (r?.ok) return location.assign(((await r.json()) as { redirect_to: string }).redirect_to);
    const code = r ? ((await r.json().catch(() => null)) as { code?: string } | null)?.code : null;
    setError(code === "reauth_required" ? "reauth" : "failed");
    setPending(false);
  }

  return (
    <Window
      title={s.deleteTitle}
      closeLabel={s.close}
      finalFocus={button}
      trigger={
        <Button ref={button} variant="secondary" icon={<Trash2 aria-hidden strokeWidth={1.75} />}>
          {s.deleteButton}
        </Button>
      }
      footer={
        plans && (
          <WindowFooter cancel={s.cancel}>
            <HoldButton
              onConfirm={remove}
              disabled={!sure || pending}
              className={`${buttonVariants({ variant: "destructive" })} max-lg:w-full`}
              strings={{ label: pending ? s.deleting : s.hold, hint: s.holdHint, holding: s.holding, cancelled: s.holdCancelled, armed: s.pressAgain, done: s.deleting }}
            />
          </WindowFooter>
        )
      }
    >
      {plans === null ? (
        <p role="alert" className="text-detail text-bad-text">
          {s.plansFailed}
        </p>
      ) : (
        <>
          <p>{s.deleteText}</p>
          {shared.length > 0 && (
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 font-semibold">{shared.length === 1 ? s.sharedOne : s.sharedMany.replace("{n}", String(shared.length))}</legend>
              {shared.map((p) => (
                <label key={p.plan_id} className="flex min-h-11 cursor-pointer items-center gap-3">
                  <Checkbox
                    checked={keep.has(p.plan_id)}
                    onChange={(e) => {
                      const next = new Set(keep);
                      if (e.target.checked) next.add(p.plan_id);
                      else next.delete(p.plan_id);
                      setKeep(next);
                    }}
                  />
                  {/* a plan title is text people wrote: shown as plain text (SEC-06) */}
                  <span className="min-w-0 [overflow-wrap:anywhere]">{s.keep.replace("{title}", () => p.title_untrusted)}</span>
                </label>
              ))}
              <p className="text-detail text-muted-foreground">{shared.length === 1 ? s.keepOne : s.keepMany}</p>
            </fieldset>
          )}
          <p className="text-detail text-muted-foreground">{s.agentsText}</p>
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <Checkbox checked={sure} onChange={(e) => setSure(e.target.checked)} aria-describedby={error ? `${id}-err` : undefined} />
            {s.confirm}
          </label>
          {error && (
            <p id={`${id}-err`} role="alert" className="text-detail text-bad-text">
              {error === "reauth" ? (
                <>
                  {s.reauth}{" "}
                  <TextLink href={signInUrl("reauth=1&")} prefetch={false} size="sm" kind="underlined">
                    {s.reauthLink}
                  </TextLink>
                </>
              ) : (
                s.failed
              )}
            </p>
          )}
        </>
      )}
    </Window>
  );
}
