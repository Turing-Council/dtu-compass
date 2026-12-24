"use client";

import { ArrowUpRight, Download, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { HoldButton } from "@/components/motion/hold-button";
import { SettingsRow } from "@/components/settings-row";
import { SignedOut } from "@/components/signed-out";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Checkbox } from "@/components/ui/checkbox";
import { Window, WindowFooter } from "@/components/ui/dialog";
import { TextLink } from "@/components/ui/text-link";
import { signInUrl } from "@/lib/call-tool";
import type { Dict } from "@/lib/i18n";
import { getMe } from "@/lib/me";

type Strings = Dict["info"]["privacy"]["account"] & { holding: string; holdCancelled: string; pressAgain: string };
type State = { accountUrl?: string } | "out";

const back = () => `${location.pathname}#your-account`;

/**
 * Download my data and delete my account (ACC-04). Web-only (02-architecture §5.3): /api/account/* takes only the session
 * cookie, so no agent or the assistant can reach it. Signed out it is one link that signs in and comes back. The council
 * account and what other assistants may do live in Keycloak, linked from here.
 */
export default function AccountIslandBody({ s }: { s: Strings }) {
  const [state, setState] = useState<State>();

  useEffect(() => {
    // No answer, or an api without sign-in: there is nothing to show.
    void getMe().then((me) => me && setState(me.user ? { accountUrl: me.account_url } : "out"));
  }, []);

  if (!state) return null;
  if (state === "out")
    return (
      <TextLink href={signInUrl(back())} prefetch={false} className="-mt-2 self-start">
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
        <DeleteAccount s={s} />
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
 * The window that deletes the account, with every plan in it. It needs the box ticked and then the button held (T12), and a recent
 * sign-in: on `reauth_required` it offers a fresh one, back to this section. Home then says that it is done (account-deleted.tsx).
 */
function DeleteAccount({ s }: { s: Strings }) {
  const [sure, setSure] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"reauth" | "signedOut" | "failed" | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  async function remove() {
    if (pending || !sure) return;
    setPending(true);
    setError(null);
    const r = await fetch("/api/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ anonymise_plan_ids: [] }),
    }).catch(() => null);
    if (r?.ok) {
      const home = ((await r.json()) as { redirect_to: string }).redirect_to;
      const to = new URL("#account-deleted", new URL(home, location.origin));
      if (/^\/da(\/|$)/.test(location.pathname)) to.pathname = "/da"; // the server doesn't know the language of this page
      location.assign(to); // a full load: every part of the site depends on who is signed in
      return;
    }
    const code = r ? ((await r.json().catch(() => null)) as { code?: string } | null)?.code : null;
    setError(code === "reauth_required" ? "reauth" : r?.status === 401 ? "signedOut" : "failed");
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
        <WindowFooter cancel={s.cancel}>
          <HoldButton
            onConfirm={remove}
            disabled={!sure || pending}
            className={`${buttonVariants({ variant: "destructive" })} max-lg:w-full`}
            strings={{ label: pending ? s.deleting : s.hold, hint: s.holdHint, holding: s.holding, cancelled: s.holdCancelled, armed: s.pressAgain, done: s.deleting }}
          />
        </WindowFooter>
      }
    >
      <p>{s.deleteText}</p>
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
              <TextLink href={signInUrl(back(), true)} prefetch={false} size="sm" kind="underlined">
                {s.signInAgain}
              </TextLink>
            </>
          ) : error === "signedOut" ? (
            <SignedOut s={s} to={back()} />
          ) : (
            s.failed
          )}
        </p>
      )}
    </Window>
  );
}
