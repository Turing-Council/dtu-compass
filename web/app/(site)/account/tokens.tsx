"use client";

import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SettingsRow } from "@/components/settings-row";
import { SignedOut } from "@/components/signed-out";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/dialog";
import { useLater } from "@/components/use-later";
import type { components } from "@/lib/api/schema";
import { callTool } from "@/lib/call-tool";
import { fill } from "@/lib/format";
import { dayText } from "@/lib/when";
import type { Loaded } from "./account";
import type { AccountStrings } from "./parts";

const loadForm = () => import("./new-token");

export type Token = components["schemas"]["TokenOut"];
const FEW = 3; // more than these wait behind "Show all"
const row = (id: string) => document.getElementById(`token-${id}`);

/**
 * The access tokens (ACC-05). "New token" first asks the server whether the last sign-in is recent enough, so nobody fills in the
 * form for nothing; the server checks again when the token is made. A revoked token leaves a line behind that says so. Names are
 * text people wrote, shown as text (SEC-06).
 */
export function Tokens({ list, s, locale }: { list: Loaded["tokens"]; s: AccountStrings; locale: "en" | "da" }) {
  const [now] = useState(() => new Date());
  const [tokens, setTokens] = useState(list.tokens);
  const [revoked, setRevoked] = useState<ReadonlySet<string>>(new Set());
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState<Token | null>(null); // the window "Revoke …?"
  const [revoking, setRevoking] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string | null; signedOut: boolean } | null>(null); // null: at "New token"
  const [checking, setChecking] = useState(false);
  const [making, setMaking] = useState<{ start: "new" | "reauth"; n: number } | null>(null); // a new window each time, empty again
  const [goTo, setGoTo] = useState<string | null>(null); // the row that gets the focus once it is there
  const add = useRef<HTMLButtonElement>(null);
  const form = useLater(loadForm);
  const live = tokens.length - revoked.size;
  const full = live >= list.max_tokens;

  async function open() {
    if (checking || full) return;
    setChecking(true);
    const r = await callTool("/api/v1/list_personal_tokens");
    setChecking(false);
    setFailed(r.status === 401 ? { id: null, signedOut: true } : null);
    if (r.status === 401) return;
    setMaking((m) => ({ start: r.body && !r.body.signed_in_recently ? "reauth" : "new", n: (m?.n ?? 0) + 1 })); // no answer: the server still checks at the end
    form.setOpen(true);
  }
  // Back from signing in again: go on where it stopped.
  useEffect(() => {
    if (location.hash !== "#new-token") return;
    history.replaceState(history.state, "", "#tokens");
    document.getElementById("tokens")?.scrollIntoView();
    void open(); // eslint-disable-line react-hooks/set-state-in-effect -- once, on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (goTo) row(goTo)?.focus();
  }, [goTo]);

  async function revoke(t: Token) {
    if (revoking) return;
    setRevoking(t.token_id);
    setFailed(null);
    const r = await callTool("/api/v1/revoke_personal_token", { token_id: t.token_id });
    setRevoking(null);
    if (!r.body && r.status !== 404) return setFailed({ id: t.token_id, signedOut: r.status === 401 }); // 404: it was revoked already
    setRevoked((ids) => new Set(ids).add(t.token_id));
    setGoTo(t.token_id);
  }

  const about = (t: Token) => {
    const can = t.scopes.length > 1 ? s.canBoth : t.scopes[0] === "plans:write" ? s.canChange : s.canRead;
    const day = (iso: string) => dayText(iso, now, locale, s);
    return `${can} ${t.last_used_at ? fill(s.madeUsed, { made: day(t.created_at), used: day(t.last_used_at) }) : fill(s.madeUnused, { made: day(t.created_at) })}`;
  };
  const problem = (
    <p role="alert" className="text-detail text-bad-text">
      {failed?.signedOut ? <SignedOut s={s} /> : s.failed}
    </p>
  );
  const shown = all ? tokens : tokens.slice(0, FEW);
  return (
    <div className="flex flex-col gap-4">
      {tokens.length > 0 && (
        <ul className="-mt-2 flex flex-col">
          {shown.map((t) => (
            <li key={t.token_id} id={`token-${t.token_id}`} tabIndex={-1} className="rounded-xs outline-offset-2">
              {revoked.has(t.token_id) ? (
                <p className="border-b py-4 text-detail text-muted-foreground [overflow-wrap:anywhere]">{fill(s.revoked, { name: t.name_untrusted })}</p>
              ) : (
                <SettingsRow title={<span className="[overflow-wrap:anywhere]">{t.name_untrusted}</span>} text={about(t)}>
                  <div className="flex flex-col gap-1.5 lg:items-end">
                    <Button variant="secondary" loading={revoking === t.token_id} onClick={() => setAsking(t)}>
                      {revoking === t.token_id ? s.revoking : s.revoke}
                      <span className="sr-only"> {t.name_untrusted}</span>
                    </Button>
                    {failed?.id === t.token_id && problem}
                  </div>
                </SettingsRow>
              )}
            </li>
          ))}
        </ul>
      )}
      {!all && tokens.length > FEW && (
        <button
          type="button"
          onClick={() => {
            setAll(true);
            setGoTo(tokens[FEW].token_id);
          }}
          className="hit-pad min-h-6 self-start rounded-xs text-button text-link underline-offset-4 hover:underline"
        >
          {fill(s.showAll, { n: tokens.length })}
        </button>
      )}
      <div className="flex flex-col gap-2 lg:items-start">
        <Button
          ref={add}
          variant="secondary"
          icon={<Plus aria-hidden strokeWidth={1.75} />}
          loading={checking}
          disabled={full}
          focusableWhenDisabled
          aria-describedby={full ? "tokens-full" : undefined}
          {...form.soon}
          onClick={() => void open()}
          className="max-lg:h-(--control-lg) data-disabled:cursor-not-allowed data-disabled:opacity-45 data-disabled:hover:bg-field"
        >
          {s.newToken}
        </Button>
        {failed?.id === null && problem}
        {full && (
          <p id="tokens-full" className="text-detail text-muted-foreground">
            {fill(s.max, { n: list.max_tokens })}
          </p>
        )}
      </div>
      <Confirm
        open={asking !== null}
        onOpenChange={(o) => !o && setAsking(null)}
        title={fill(s.revokeTitle, { name: asking?.name_untrusted ?? "" })}
        cancel={s.keepToken}
        action={s.revokeToken}
        onConfirm={() => asking && void revoke(asking)}
      >
        {s.revokeText}
      </Confirm>
      {making && form.open && form.Part && (
        <form.Part
          key={making.n}
          start={making.start}
          s={s}
          max={list.max_tokens}
          onMade={(t) => setTokens((ts) => [t, ...ts])}
          // The new token's row, or the button when none was made.
          finalFocus={(made) => (made && row(made)) || add.current || true}
        />
      )}
      {form.problem}
    </div>
  );
}
