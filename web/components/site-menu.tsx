"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MenuIcon, UserIcon } from "lucide-react";
import { onAnswered } from "@/lib/approval";
import { getMe, getWaiting, onNews } from "@/lib/me";
import type { MenuStrings } from "./site-menu-body";
import { readTheme, showTheme, subscribeTheme } from "./theme";
import { useLater } from "./use-later";

const load = () => import("./site-menu-body");

/** The person, or null when signed out; false when the api has no web sign-in (or did not answer), undefined until it did. */
export type Person = { display_name: string } | null | false | undefined;

/**
 * The person button (from 1024 px) and ☰ (below), one menu behind both (site-menu-body.tsx). Who is signed in is asked
 * from the browser (lib/me.ts, one request shared with the assistant), so CDN-cached pages are the same for everyone
 * (02-architecture §4.6). The button has its size from the start, so nothing moves when the answer comes.
 */
export function SiteMenu({ s, locale }: { s: MenuStrings; locale: "en" | "da" }) {
  const [me, setMe] = useState<Person>(undefined);
  const [waiting, setWaiting] = useState(0);
  const menu = useLater(load, { early: true });
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    void getMe().then(async (body) => {
      setMe(body ? body.user : false);
      if (body?.user) setWaiting(await getWaiting());
    });
  }, []);
  useEffect(() => onAnswered(() => setWaiting((n) => Math.max(0, n - 1))), []); // the dot goes with the last answer
  useEffect(
    () =>
      onNews(({ name, waiting }) => {
        if (name !== undefined) setMe((me) => me && { ...me, display_name: name });
        if (waiting !== undefined) setWaiting(waiting);
      }),
    [],
  );
  // If hydration fails React renders the whole document again, which drops the theme the head script set; put it back.
  // Another tab's choice is followed here too, menu open or not.
  useLayoutEffect(() => showTheme(readTheme()), []);
  useEffect(() => subscribeTheme(() => {}), []);

  const requests = waiting === 0 ? "" : waiting === 1 ? s.requestWaits : s.requestsWait.replace("{n}", String(waiting));
  const name = me ? s.accountOf.replace("{name}", me.display_name) : s.menu;
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={[name, requests].filter(Boolean).join(", ")}
        aria-haspopup="menu"
        {...menu.button}
        className="tactile relative inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-muted aria-expanded:bg-muted lg:size-10"
      >
        <MenuIcon aria-hidden strokeWidth={1.75} className="size-6 lg:hidden" />
        {me ? (
          <span aria-hidden className="hidden size-7 items-center justify-center rounded-full bg-inverse text-small font-semibold text-inverse-foreground uppercase lg:flex">
            {me.display_name.trim().charAt(0) || "?"}
          </span>
        ) : (
          <UserIcon aria-hidden strokeWidth={1.75} className="hidden size-5 lg:block" />
        )}
        {waiting > 0 && <span aria-hidden className="absolute top-1.5 right-1.5 size-3 rounded-full border-2 border-card bg-good lg:top-1 lg:right-1" />}
      </button>
      {menu.Part && <menu.Part open={menu.open} onOpenChange={menu.setOpen} button={button} me={me} waiting={waiting} s={s} locale={locale} />}
      {menu.problem}
    </>
  );
}
