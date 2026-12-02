"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { formOf, profileChanges, type ProfileForm, startTerms } from "@/lib/account";
import type { components } from "@/lib/api/schema";

type S = Record<string, string>;
type Me = components["schemas"]["GetMeOut"];
type Token = components["schemas"]["TokenOut"];
type Created = components["schemas"]["CreatePersonalTokenOut"];
type Profile = components["schemas"]["ProfileOut"];
type Scope = Token["scopes"][number];
type Tool =
  | "/api/v1/get_me"
  | "/api/v1/update_me"
  | "/api/v1/update_display_name"
  | "/api/v1/list_personal_tokens"
  | "/api/v1/create_personal_token"
  | "/api/v1/revoke_personal_token";
type Answer = { status: number; body: Record<string, unknown> | null };
type Loaded = { me: Me; tokens: Token[]; max: number; accountUrl: string };

// Class strings of the house components, inlined like approvals.tsx does: ui/Input's `cn` and the planner's helpers
// (app/(site)/plan/shared.ts) would add their client code to this route.
const FIELD = "h-10 w-full min-w-0 rounded-md border border-input bg-card px-3 text-body text-card-foreground placeholder:text-muted-foreground focus-visible:border-ring";
const BTN =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-md border border-input px-5 text-body font-medium transition-transform duration-150 ease-out hover:bg-accent active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50";
const BTN_PRIMARY =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-md bg-primary px-5 text-body font-medium text-primary-foreground transition-transform duration-150 ease-out hover:bg-primary/90 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50";
const LINK = "underline underline-offset-4";
const fill = (t: string, vars: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

/** A same-origin POST to a registry tool with the session cookie (CSRF: the api checks Sec-Fetch-Site / Origin). */
async function post(tool: Tool, body: object = {}): Promise<Answer> {
  try {
    const r = await fetch(tool, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  } catch {
    return { status: 0, body: null };
  }
}

/**
 * The account page (ACC-03, ACC-05): profile (display name, programme, start term, language) and personal access
 * tokens. The token tools are web-only (`auth="web"`): no agent, token or the assistant can reach them. A new token is
 * shown once, here; creating one needs a sign-in within the last 10 minutes, otherwise it offers a fresh sign-in back
 * to the tokens section. Token names are text people wrote and are shown as text (SEC-06). After the first load the
 * page changes its state from the tools' answers, never by reloading, so a failed refresh can't hide a new token.
 */
export function Account({
  s,
  locale,
  periods,
  lines,
  links,
}: {
  s: S;
  locale: "en" | "da";
  periods: S;
  lines: { code: string; name: string }[];
  links: { approvals: string; privacy: string };
}) {
  const [state, setState] = useState<Loaded | "loading" | "signedOut" | "unavailable">("loading");
  const [form, setForm] = useState<ProfileForm>({ name: "", programme: "", start: "", lang: "en" });
  const [tokenName, setTokenName] = useState("");
  const [scopes, setScopes] = useState<Set<Scope>>(new Set(["plans:read"]));
  const [fresh, setFresh] = useState<{ name: string; token: string } | null>(null);
  const [profileNote, setProfileNote] = useState("");
  const [tokenNote, setTokenNote] = useState<string | "reauth">("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null); // the token whose Revoke was clicked once
  const freshRef = useRef<HTMLDivElement>(null);
  useEffect(() => freshRef.current?.focus(), [fresh]); // screen readers land on the once-only token

  const load = useCallback(async () => {
    const r = await fetch("/api/auth/me", { cache: "no-store" }).catch(() => null);
    const who = r?.ok ? ((await r.json()) as { user: unknown; account_url: string }) : null;
    if (!who) return setState("unavailable");
    if (!who.user) return setState("signedOut");
    const [me, list] = await Promise.all([post("/api/v1/get_me"), post("/api/v1/list_personal_tokens")]);
    if (me.status !== 200 || list.status !== 200) return setState("unavailable");
    const m = me.body as Me;
    const l = list.body as { tokens: Token[]; max_tokens: number };
    setState({ me: m, tokens: l.tokens, max: l.max_tokens, accountUrl: who.account_url });
    setForm(formOf(m));
  }, []);
  useEffect(() => {
    void load(); // eslint-disable-line react-hooks/set-state-in-effect
  }, [load]);

  if (state === "loading") return <p className="mt-6 text-muted-foreground">{s.loading}</p>;
  if (state === "unavailable") return <p className="mt-6">{s.unavailable}</p>;
  if (state === "signedOut") {
    return (
      <p className="mt-6">
        {s.signedOut}{" "}
        <a className={LINK} href={`/api/auth/login?return_to=${encodeURIComponent(location.pathname)}`}>
          {s.signIn}
        </a>
      </p>
    );
  }
  const loaded = state;
  const { me, tokens, max } = loaded;

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProfileNote("");
    const change = profileChanges(me, form);
    let next: Me = me;
    let ok = true;
    // One after the other: each answer is the whole profile, so the last one has both changes.
    if (change.display_name !== null) {
      const a = await post("/api/v1/update_display_name", { display_name: change.display_name });
      ok = a.status === 200;
      if (ok) next = { ...next, ...(a.body as Profile) };
    }
    if (ok && change.me) {
      const a = await post("/api/v1/update_me", change.me);
      ok = a.status === 200;
      if (ok) next = { ...next, ...(a.body as Profile) };
    }
    setBusy(false);
    setProfileNote(ok ? s.saved : s.saveFailed);
    setState({ ...loaded, me: next });
    if (ok) setForm(formOf(next));
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setTokenNote("");
    setFresh(null);
    const r = await post("/api/v1/create_personal_token", { name: tokenName.trim(), scopes: [...scopes] });
    setBusy(false);
    const code = r.body?.code;
    if (r.status === 200) {
      const { token, ...row } = r.body as Created;
      setFresh({ name: row.name_untrusted, token });
      setTokenName("");
      setState({ ...loaded, tokens: [row, ...tokens] });
    } else setTokenNote(code === "recent_sign_in_required" ? "reauth" : code === "too_many_tokens" ? fill(s.max, { max }) : code === "token_rate_limited" ? s.perDay : s.failed);
  }

  async function revoke(t: Token) {
    if (confirming !== t.token_id) return setConfirming(t.token_id); // first click only asks
    setConfirming(null);
    setBusy(true);
    setTokenNote("");
    const r = await post("/api/v1/revoke_personal_token", { token_id: t.token_id });
    setBusy(false);
    setTokenNote(r.status === 200 ? s.revoked : s.failed);
    if (r.status === 200) setState({ ...loaded, tokens: tokens.filter((x) => x.token_id !== t.token_id) });
  }

  const when = (iso: string) => new Date(iso).toLocaleString(locale === "da" ? "da-DK" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
  const back = encodeURIComponent(`${location.pathname}#tokens`);
  const field = "flex flex-col gap-1.5 text-caption font-medium";
  return (
    <>
      <section aria-labelledby="profile-h" className="mt-8">
        <h2 id="profile-h" className="text-body font-semibold">
          {s.profileTitle}
        </h2>
        <form onSubmit={saveProfile} className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className={`${field} sm:col-span-2`}>
            {s.displayName}
            <input className={FIELD} value={form.name} maxLength={80} placeholder={s.anonymous} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-describedby="name-hint" />
            <span id="name-hint" className="font-normal text-muted-foreground">
              {s.displayNameHint}
            </span>
          </label>
          <label className={field}>
            {s.programme}
            <select className={FIELD} value={form.programme} onChange={(e) => setForm({ ...form, programme: e.target.value })}>
              {!me.programme && <option value="">{s.notSet}</option>}
              {me.programme && !lines.some((l) => l.code === me.programme) && <option value={me.programme}>{me.programme}</option>}
              {lines.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <label className={field}>
            {s.startTerm}
            <select className={FIELD} value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })}>
              {!me.start_term && <option value="">{s.notSet}</option>}
              {startTerms(me.start_term, new Date().getFullYear()).map((t) => (
                <option key={t} value={t}>
                  {periods[t.slice(5)]} {t.slice(0, 4)}
                </option>
              ))}
            </select>
          </label>
          <label className={field}>
            {s.language}
            <select className={FIELD} value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value as ProfileForm["lang"] })}>
              <option value="en">English</option>
              <option value="da">Dansk</option>
            </select>
          </label>
          <div className="flex items-center gap-4 sm:col-span-2">
            <button type="submit" className={BTN_PRIMARY} disabled={busy}>
              {s.save}
            </button>
            <p role="status" className="text-caption">
              {profileNote}
            </p>
          </div>
        </form>
      </section>

      <section id="tokens" aria-labelledby="tokens-h" className="mt-10 scroll-mt-4 border-t pt-6">
        <h2 id="tokens-h" className="text-body font-semibold">
          {s.tokensTitle}
        </h2>
        <p className="mt-2 text-muted-foreground">{s.tokensText}</p>
        {fresh && (
          <div ref={freshRef} tabIndex={-1} aria-labelledby="fresh-h" role="group" className="mt-4 rounded-md border border-ring p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <p id="fresh-h" className="text-caption font-medium">
              {fill(s.newToken, { name: fresh.name })}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 rounded-md bg-muted px-3 py-2 font-mono text-caption [overflow-wrap:anywhere]">{fresh.token}</code>
              <CopyButton text={fresh.token} label={s.copyToken} done={s.copied} />
              <button type="button" className={BTN} onClick={() => setFresh(null)}>
                {s.stored}
              </button>
            </div>
          </div>
        )}
        <p role="status" className="mt-4 empty:hidden">
          {tokenNote === "reauth" ? (
            <>
              {s.reauth}{" "}
              <a href={`/api/auth/login?reauth=1&return_to=${back}`} className={LINK}>
                {s.reauthLink}
              </a>
            </>
          ) : (
            tokenNote
          )}
        </p>
        {tokens.length === 0 ? (
          <p className="mt-4 text-muted-foreground">{s.tokensEmpty}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {tokens.map((t) => (
              <li key={t.token_id} className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-medium [overflow-wrap:anywhere]">{t.name_untrusted}</p>
                  <p className="text-caption font-normal text-muted-foreground">
                    {t.scopes.map((sc) => (sc === "plans:read" ? s.read : s.write)).join(", ")} · {fill(s.created, { when: when(t.created_at) })} ·{" "}
                    {t.last_used_at ? fill(s.lastUsed, { when: when(t.last_used_at) }) : s.neverUsed}
                  </p>
                </div>
                <button type="button" className={BTN} disabled={busy} onClick={() => revoke(t)}>
                  {confirming === t.token_id ? s.revokeConfirm : s.revoke}
                </button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={create} className="mt-6 flex flex-col gap-4 rounded-md border p-4">
          <h3 className="text-body font-medium">{s.createTitle}</h3>
          <label className={field}>
            {s.tokenName}
            <input className={FIELD} value={tokenName} required maxLength={80} placeholder={s.tokenPlaceholder} onChange={(e) => setTokenName(e.target.value)} />
          </label>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-caption font-medium">{s.tokenScopes}</legend>
            {(["plans:read", "plans:write"] as const).map((sc) => (
              <label key={sc} className="flex min-h-11 cursor-pointer items-center gap-3 text-caption">
                <input
                  type="checkbox"
                  checked={scopes.has(sc)}
                  onChange={(e) => {
                    const next = new Set(scopes);
                    if (e.target.checked) next.add(sc);
                    else next.delete(sc);
                    setScopes(next);
                  }}
                  className="size-4 shrink-0 accent-primary"
                />
                {sc === "plans:read" ? s.read : s.write}
              </label>
            ))}
          </fieldset>
          <div>
            <button type="submit" className={BTN_PRIMARY} disabled={busy || scopes.size === 0 || tokens.length >= max}>
              {s.create}
            </button>
          </div>
          {tokens.length >= max && <p className="text-caption">{fill(s.max, { max })}</p>}
        </form>
      </section>

      <section aria-labelledby="more-h" className="mt-10 border-t pt-6">
        <h2 id="more-h" className="text-body font-semibold">
          {s.moreTitle}
        </h2>
        <ul className="mt-3 flex flex-col gap-2">
          <li>
            <a href={links.approvals} className={LINK}>
              {s.approvals}
            </a>
          </li>
          <li>
            <a href={links.privacy} className={LINK}>
              {s.privacy}
            </a>
          </li>
          <li>
            <a href={state.accountUrl} className={LINK}>
              {s.council}
            </a>
          </li>
        </ul>
      </section>
    </>
  );
}
