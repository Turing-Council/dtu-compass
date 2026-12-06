"use client";

import { useEffect, useState } from "react";
import { getMe } from "@/lib/me";

type Texts = { signIn: string; signOut: string; signedInAs: string; account: string };
type Me = { display_name: string } | null;

const LINK = "-m-1 rounded-md p-1 text-caption underline-offset-4 hover:underline";
// Sign in: the primary pill (white on navy, navy on paper), written out for the same bundle reason as below.
const PILL = "inline-flex h-9 items-center rounded-full bg-primary px-4 text-caption font-medium text-primary-foreground transition-colors hover:bg-primary/90";

/**
 * Sign in, or the account page link and sign out, in the header (#87, ACC-03). Asks the api who is signed in from the
 * browser (lib/me.ts: one request, shared with the assistant), so CDN-cached pages stay the same for everyone
 * (02-architecture §4.6). Renders nothing until it knows, and nothing at all when the api has
 * no web sign-in (AUTH_ENABLED off: /api/auth/me is a 404). Sign-in is a plain link (a full page load through the
 * council sign-in); sign-out is a same-origin POST (CSRF-checked by the api; it also ends the Keycloak session
 * server-side) whose answer is the page to load next.
 */
export function AccountControl({ texts, accountHref }: { texts: Texts; accountHref: string }) {
  const [me, setMe] = useState<Me | undefined>(undefined);
  useEffect(() => {
    void getMe().then((body) => setMe(body?.user));
  }, []);

  if (me === undefined) return null;
  if (me === null) {
    return (
      // Rendered only after the fetch, so in the browser: `location` is this page.
      <a href={`/api/auth/login?return_to=${encodeURIComponent(location.pathname + location.search)}`} className={PILL}>
        {texts.signIn}
      </a>
    );
  }
  const signOut = async () => {
    // A full page load either way: every part of the page may depend on who is signed in.
    const r = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    const to = r?.ok ? ((await r.json()) as { redirect_to: string }).redirect_to : null;
    if (to) location.assign(to);
    else location.reload();
  };
  return (
    <>
      <a href={accountHref} className={LINK}>
        {texts.account}
      </a>
      {/* A plain button styled like the other header links (the ui/Button's client code would cost every route ~20 KB). */}
      <button type="button" onClick={signOut} title={texts.signedInAs.replace("{name}", me.display_name)} className={LINK}>
        {texts.signOut}
      </button>
    </>
  );
}
