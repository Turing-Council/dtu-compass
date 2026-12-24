"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { CodeBox } from "@/components/code-box";
import { SignInAgain } from "@/components/sign-in-again";
import { SignedOut } from "@/components/signed-out";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Window, WindowFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/input";
import { MAX_NAME, nameTooLong } from "@/lib/account";
import { callTool, signInUrl } from "@/lib/call-tool";
import { fill } from "@/lib/format";
import type { AccountStrings } from "./parts";
import type { Token } from "./tokens";

type Scope = Token["scopes"][number];

/**
 * Makes a token (ACC-05): a form, then the token itself, once. While it shows, only "I stored it" closes the window. With an old
 * sign-in it asks for a new one first, and comes back with the form open.
 */
export default function NewToken({ start, s, max, onMade, finalFocus }: { start: "new" | "reauth"; s: AccountStrings; max: number; onMade: (t: Token) => void; finalFocus: (made: string | null) => HTMLElement | true }) {
  const [reauth, setReauth] = useState(start === "reauth");
  const [open, setOpen] = useState(true);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<readonly Scope[]>(["plans:read"]);
  const [tried, setTried] = useState(false);
  const [making, setMaking] = useState(false);
  const [problem, setProblem] = useState<ReactNode>(null);
  const [made, setMade] = useState<{ row: Token; token: string } | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (made) box.current?.querySelector("pre")?.focus();
  }, [made]);

  if (reauth)
    return (
      <SignInAgain
        open={open}
        onOpenChange={setOpen}
        title={s.reauthTitle}
        text={s.reauthText}
        href={signInUrl(`${location.pathname}#new-token`, true)}
        action={s.signInAgain}
        cancel={s.cancel}
        closeLabel={s.close}
        finalFocus={() => finalFocus(null)}
      />
    );

  const nameError = !name.trim() ? s.tokenNameMissing : nameTooLong(name) ? s.nameTooLong : undefined;
  async function make(e: React.FormEvent) {
    e.preventDefault();
    if (making) return;
    setTried(true);
    if (nameError) return field.current?.focus();
    if (!scopes.length) return first.current?.focus();
    setMaking(true);
    setProblem(null);
    const r = await callTool("/api/v1/create_personal_token", { name: name.trim(), scopes });
    setMaking(false);
    if (r.body) {
      const { token, ...row } = r.body;
      setMade({ row, token });
      onMade(row);
    } else if (r.code === "recent_sign_in_required") setReauth(true);
    else if (r.status === 401) setProblem(<SignedOut s={s} />);
    else setProblem(r.code === "too_many_tokens" ? fill(s.max, { n: max }) : r.code === "token_rate_limited" ? s.perDay : s.failed);
  }

  const rights = made && (made.row.scopes.length > 1 ? s.forBoth : made.row.scopes[0] === "plans:write" ? s.forChange : s.forRead);
  return (
    <Window
      open={open}
      onOpenChange={setOpen}
      title={made ? s.madeTitle : s.newToken}
      text={made ? undefined : s.newText}
      closeLabel={made ? undefined : s.close}
      initialFocus={field}
      finalFocus={() => finalFocus(made?.row.token_id ?? null)}
      footer={
        made ? (
          <WindowFooter>
            <Button onClick={() => setOpen(false)}>{s.stored}</Button>
          </WindowFooter>
        ) : (
          <WindowFooter cancel={s.cancel}>
            <Button type="submit" form="new-token-form" loading={making}>
              {making ? s.making : s.make}
            </Button>
          </WindowFooter>
        )
      }
    >
      {made ? (
        <div ref={box} className="flex flex-col gap-4">
          <p>{s.madeText}</p>
          <CodeBox text={made.token} copy={s.copy} copied={s.copied} />
          <p className="text-detail text-muted-foreground [overflow-wrap:anywhere]">{fill(rights!, { name: made.row.name_untrusted })}</p>
        </div>
      ) : (
        <form id="new-token-form" onSubmit={make} noValidate className="flex flex-col gap-5">
          <Field ref={field} label={s.tokenName} help={s.tokenNameHelp} error={tried ? nameError : undefined} autoComplete="off" value={name} maxLength={MAX_NAME * 2} onChange={(e) => setName(e.target.value)} />
          <fieldset aria-describedby="token-may-error" className="flex flex-col gap-1">
            <legend className="mb-1 text-detail font-semibold">{s.tokenMay}</legend>
            {(["plans:read", "plans:write"] as const).map((scope, i) => (
              <label key={scope} className="flex min-h-(--control-sm) cursor-pointer items-center gap-2.5">
                <Checkbox ref={i ? undefined : first} checked={scopes.includes(scope)} onChange={(e) => setScopes((now) => (e.target.checked ? [...now, scope] : now.filter((x) => x !== scope)))} />
                {scope === "plans:read" ? s.read : s.change}
              </label>
            ))}
            <p id="token-may-error" role="alert" className="text-small text-bad-text empty:hidden">
              {tried && !scopes.length ? s.mayMissing : ""}
            </p>
          </fieldset>
          <p role="alert" className="text-detail text-bad-text empty:hidden">
            {problem}
          </p>
        </form>
      )}
    </Window>
  );
}
