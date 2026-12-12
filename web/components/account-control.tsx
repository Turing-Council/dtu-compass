"use client";

import { useEffect, useRef, useState } from "react";
import { getMe } from "@/lib/me";

type Texts = { signIn: string; signOut: string; signedInAs: string; account: string };
type Me = { display_name: string } | null;

const ITEM = "mt-1 block w-full cursor-pointer rounded-md px-3 py-2 text-left transition-colors hover:bg-foreground/8 focus-visible:bg-foreground/8 focus-visible:outline-hidden";
// Sign in: the primary pill (white on navy, navy on paper), written out for the same bundle reason as below.
const PILL = "inline-flex h-9 items-center rounded-full bg-primary px-4 text-caption font-medium text-primary-foreground transition-colors hover:bg-primary/90";

/**
 * Sign in, or an avatar menu (who is signed in, the account page, sign out) in the header (#87, ACC-03). Asks the api who is signed in from the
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
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = menu.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !el.contains(e.target as Node)) {
        el.open = false;
        if (e instanceof KeyboardEvent) el.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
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
  const initial = me.display_name.trim().charAt(0) || "?";
  const signOut = async () => {
    // A full page load either way: every part of the page may depend on who is signed in.
    const r = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    const to = r?.ok ? ((await r.json()) as { redirect_to: string }).redirect_to : null;
    if (to) location.assign(to);
    else location.reload();
  };
  const signedInAs = texts.signedInAs.replace("{name}", me.display_name);
  return (
    // A native disclosure menu: no menu library in every route's bundle. Closes on outside click, Escape and navigation.
    <details ref={menu} className="relative">
      <summary
        aria-label={signedInAs}
        title={signedInAs}
        className="flex size-9 cursor-pointer list-none items-center justify-center rounded-full bg-primary text-caption font-semibold text-primary-foreground uppercase transition-opacity select-none hover:opacity-90 [&::-webkit-details-marker]:hidden"
      >
        {initial}
      </summary>
      <div className="absolute right-0 z-50 mt-2 w-56 rounded-lg border bg-popover p-1 text-caption text-popover-foreground shadow-lg">
        <div className="border-b px-3 py-2">
          <div className="text-muted-foreground">{texts.signedInAs.replace("{name}", "").trim()}</div>
          <div className="truncate font-medium">{me.display_name}</div>
        </div>
        <a href={accountHref} className={ITEM}>
          {texts.account}
        </a>
        <button type="button" onClick={signOut} className={ITEM}>
          {texts.signOut}
        </button>
      </div>
    </details>
  );
}
