"use client";

import { useEffect, useId, useState } from "react";
import { HoldButton } from "@/components/motion/hold-button";
import { buttonVariants } from "@/components/ui/button-variants";
import type { components } from "@/lib/api/schema";
import type { Dict } from "@/lib/i18n";

type Strings = Dict["info"]["privacy"]["account"] & { holding: string; holdCancelled: string; pressAgain: string };
type Plan = components["schemas"]["PlanSummaryOut"];
type State = { accountUrl: string; plans: Plan[] | null } | null; // plans null: get_me failed

const LINK = "text-link underline";

/**
 * Export my data and delete my account (ACC-04). Web-only (02-architecture §5.3): /api/account/* takes only the session
 * cookie, so no agent or the assistant can reach it. Deleting asks, per public or link-only plan, whether to keep it
 * online without the owner's name (default: delete), needs the consent box ticked and then the button held (T12), and needs a recent sign-in: on `reauth_required` it offers a
 * fresh sign-in back to this section. The council account and agent consents live in Keycloak, linked from here.
 */
export default function AccountIslandBody({ s }: { s: Strings }) {
  const [state, setState] = useState<State | undefined>(undefined);
  const [keep, setKeep] = useState<Set<string>>(new Set());
  const [sure, setSure] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"reauth" | "failed" | null>(null);
  const id = useId();

  useEffect(() => {
    (async () => {
      const r = await fetch("/api/auth/me", { cache: "no-store" });
      const me = r.ok ? ((await r.json()) as { user: unknown; account_url: string }) : null;
      if (!me?.user) return setState(null);
      // Without the list nobody can choose which shared plans to keep: then no delete form, never "no plans".
      const plans = await fetch("/api/v1/get_me", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
        .then(async (r) => (r.ok ? ((await r.json()) as { plans: Plan[] }).plans : null))
        .catch(() => null);
      setState({ accountUrl: me.account_url, plans });
    })().catch(() => setState(null));
  }, []);

  if (!state) return null;
  const shared = state.plans?.filter((p) => p.visibility !== "private") ?? [];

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

  const back = encodeURIComponent(`${location.pathname}#account`);
  return (
    <section id="account" aria-labelledby="account-h" className="mt-12 scroll-mt-4 border-t pt-6">
      <h2 id="account-h" className="text-h2">
        {s.title}
      </h2>
      <div className="mt-4 flex flex-col gap-4 text-muted-foreground">
        <p>{s.intro}</p>
        <h3 className="text-body font-medium text-foreground">{s.exportTitle}</h3>
        <p>{s.exportText}</p>
        <div>
          <a href="/api/account/export" download className={buttonVariants({ variant: "secondary", size: "lg" })}>
            {s.exportButton}
          </a>
        </div>
        <h3 className="text-body font-medium text-foreground">{s.deleteTitle}</h3>
        <p>{s.deleteText}</p>
        <p>
          {s.councilText}{" "}
          <a href={state.accountUrl} className={LINK} rel="noopener">
            {s.councilLink}
          </a>
        </p>
        <p>{s.agentsText}</p>
        {state.plans === null ? (
          <p role="alert" className="border-l-2 border-destructive pl-3 text-caption font-medium text-foreground">
            {s.plansFailed}
          </p>
        ) : (
          <div className="flex max-w-2xl flex-col gap-4 rounded-lg border p-5">
            {shared.length > 0 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="label-mono mb-1">{s.sharedTitle}</legend>
                <p className="text-caption">{s.sharedText}</p>
                {shared.map((p) => (
                  <label key={p.plan_id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-full border border-border-strong px-4 py-2 text-caption font-medium text-foreground has-checked:border-primary has-checked:bg-glass-hover">
                    <input
                      type="checkbox"
                      checked={keep.has(p.plan_id)}
                      onChange={(e) => {
                        const next = new Set(keep);
                        if (e.target.checked) next.add(p.plan_id);
                        else next.delete(p.plan_id);
                        setKeep(next);
                      }}
                      className="size-4 shrink-0 accent-primary"
                    />
                    {/* a plan title is text people wrote: shown as plain text (SEC-06) */}
                    <span>
                      {p.title_untrusted} · {s.keep}
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            <label className="flex cursor-pointer items-start gap-3 text-caption font-medium text-foreground">
              <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} aria-describedby={error ? `${id}-err` : undefined} className="mt-0.5 size-4 shrink-0 accent-primary" />
              {s.confirm}
            </label>
            {error && (
              <p id={`${id}-err`} role="alert" className="border-l-2 border-destructive pl-3 text-caption font-medium text-foreground">
                {error === "reauth" ? (
                  <>
                    {s.reauth}{" "}
                    <a href={`/api/auth/login?reauth=1&return_to=${back}`} className={LINK}>
                      {s.reauthLink}
                    </a>
                  </>
                ) : (
                  s.failed
                )}
              </p>
            )}
            <div>
              <HoldButton
                onConfirm={remove}
                disabled={!sure || pending}
                className={buttonVariants({ variant: "destructive", size: "lg" })}
                strings={{ label: pending ? s.deleting : s.deleteButton, hint: `${s.deleteText} ${s.agentsText} ${s.deleteHint}`, holding: s.holding, cancelled: s.holdCancelled, armed: s.pressAgain, done: s.deleting }}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
