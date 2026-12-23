"use client";

import { useEffect, useRef, useState } from "react";
import { getMe } from "@/lib/me";

type Texts = { signIn: string; signOut: string; signingOut: string; signedInAs: string; account: string };
// false: the api has no web sign-in (or didn't answer).
type Me = { display_name: string } | null | false;

// Concentric with the menu (rounded-lg, p-1): 16 − 4 = 12 px. 44 px tall on touch screens.
const ITEM = "tactile rounded-inner [--pad:--spacing(1)] mt-1 flex w-full cursor-pointer items-center px-3 py-2 text-left pointer-coarse:min-h-11 hover:bg-foreground/8 focus-visible:bg-foreground/8 focus-visible:outline-hidden aria-disabled:cursor-progress";
// Sign in: the primary pill (white on navy, navy on paper), written out for the same bundle reason as below.
const PILL = "tactile hit-pad inline-flex h-9 items-center rounded-md bg-primary px-4 text-caption font-medium text-primary-foreground hover:bg-primary-hover";

/**
 * Sign in, or an avatar menu (who is signed in, the account page, sign out) in the header (#87, ACC-03). Asks the api who is signed in from the
 * browser (lib/me.ts: one request, shared with the assistant), so CDN-cached pages stay the same for everyone
 * (02-architecture §4.6). Renders nothing when the api has
 * no web sign-in (AUTH_ENABLED off: /api/auth/me is a 404). Sign-in is a plain link (a full page load through the
 * council sign-in); sign-out is a same-origin POST (CSRF-checked by the api; it also ends the Keycloak session
 * server-side) whose answer is the page to load next.
 * Until it knows, an invisible Sign in pill holds the place (the common case), so the header doesn't shift; the answer
 * fades in over it. The menu pops in from the avatar's corner when opened with the pointer.
 */
export function AccountControl({ texts, accountHref }: { texts: Texts; accountHref: string }) {
  const [me, setMe] = useState<Me | undefined>(undefined);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    void getMe().then((body) => setMe(body ? body.user : false));
  }, []);
  const pointer = useRef(false);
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

  if (me === undefined)
    return (
      <span aria-hidden className={`${PILL} invisible`}>
        {texts.signIn}
      </span>
    );
  if (me === false) return null;
  if (me === null) {
    return (
      // Rendered only after the fetch, so in the browser: `location` is this page.
      <a href={`/api/auth/login?return_to=${encodeURIComponent(location.pathname + location.search)}`} className={`${PILL} handoff`}>
        {texts.signIn}
      </a>
    );
  }
  const initial = me.display_name.trim().charAt(0) || "?";
  const signOut = async () => {
    if (leaving) return;
    setLeaving(true); // feedback at once: the request and the page load after it take a moment
    // A full page load either way: every part of the page may depend on who is signed in.
    const r = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    const to = r?.ok ? ((await r.json()) as { redirect_to: string }).redirect_to : null;
    if (to) location.assign(to);
    else location.reload();
  };
  const signedInAs = texts.signedInAs.replace("{name}", me.display_name);
  return (
    // A native disclosure menu: no menu library in every route's bundle. Closes on outside click, Escape and navigation.
    <details
      ref={menu}
      className="relative"
      onToggle={(e) => {
        const el = e.currentTarget;
        // Pointer opens pop in from the avatar (top right); keyboard opens and closes are instant (DESIGN.md).
        if (el.open && pointer.current && !matchMedia("(prefers-reduced-motion: reduce)").matches)
          el.lastElementChild?.animate({ opacity: [0, 1], scale: [0.95, 1] }, { duration: 150, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
        pointer.current = false;
      }}
    >
      <summary
        onPointerDown={() => (pointer.current = true)}
        aria-label={signedInAs}
        title={signedInAs}
        className="handoff hit-pad flex size-9 cursor-pointer list-none items-center justify-center rounded-full bg-primary text-caption font-semibold text-primary-foreground uppercase transition-opacity select-none hover:opacity-90 [&::-webkit-details-marker]:hidden"
      >
        {initial}
      </summary>
      <div className="absolute right-0 z-50 mt-2 w-56 origin-top-right rounded-lg border border-border-float bg-popover p-1 text-caption text-popover-foreground shadow-float">
        <div className="border-b px-3 py-2">
          <div className="text-muted-foreground">{texts.signedInAs.replace("{name}", "").trim()}</div>
          <div className="truncate font-medium">{me.display_name}</div>
        </div>
        <a href={accountHref} className={ITEM}>
          {texts.account}
        </a>
        <button type="button" onClick={signOut} aria-disabled={leaving || undefined} aria-busy={leaving || undefined} className={ITEM}>
          {leaving ? texts.signingOut : texts.signOut}
        </button>
      </div>
    </details>
  );
}
