"use client";

import { notFound } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Banner } from "@/components/banner";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button-variants";
import { signInUrl } from "@/lib/call-tool";
import type { Dict } from "@/lib/i18n";
import { type SignedIn, whoIsHere } from "@/lib/me";

export type PersonalStrings = Dict["personal"];
type State<T> = "loading" | "out" | "none" | "failed" | { me: SignedIn; data: T };

/**
 * What only the signed-in student sees, asked from the browser with the session cookie, so the page's HTML is the same for everyone
 * (02-architecture §4.6). `load` must be a stable function; null: it could not load, "out": the session ended meanwhile.
 */
export function usePersonal<T>(load: (me: SignedIn) => Promise<T | "out" | null>) {
  const [state, setState] = useState<State<T>>("loading");
  const ask = useCallback(async () => {
    const me = await whoIsHere();
    if (typeof me === "string") return setState(me);
    const data = await load(me);
    setState(data === "out" ? "out" : data === null ? "failed" : { me, data });
  }, [load]);
  useEffect(() => {
    void ask(); // eslint-disable-line react-hooks/set-state-in-effect -- sets state only after the answer
  }, [ask]);
  return [state, ask] as const;
}

/** What stands there instead: the way to sign in, what went wrong with "Try again", or `children`, the shape of what is loading. */
export function NotLoaded({ state, retry, s, signedOut, title, text, children }: { state: "loading" | "out" | "none" | "failed"; retry: () => Promise<void>; s: PersonalStrings; signedOut: string; title: string; text: string; children: ReactNode }) {
  const [trying, setTrying] = useState(false);
  const again = useRef<HTMLButtonElement>(null);
  const failed = state === "failed";
  // The button goes when it worked: the focus goes to the page, not lost with it.
  useLayoutEffect(() => {
    const button = again.current;
    if (failed) return () => void (button === document.activeElement && document.getElementById("main")?.focus({ preventScroll: true }));
  }, [failed]);
  if (state === "none") notFound(); // this api has no accounts
  if (state === "out")
    return (
      <EmptyState
        title={signedOut}
        actions={
          <a href={signInUrl()} className={buttonVariants()}>
            {s.signIn}
          </a>
        }
      >
        {s.signInText}
      </EmptyState>
    );
  if (failed)
    return (
      <Banner
        role="alert"
        tone="problem"
        title={title}
        action={
          <button
            ref={again}
            type="button"
            aria-disabled={trying || undefined}
            onClick={async () => {
              if (trying) return;
              setTrying(true);
              await retry();
              setTrying(false);
            }}
            className="hit-pad rounded-xs font-semibold text-link underline-offset-4 hover:underline"
          >
            {trying ? s.trying : s.tryAgain}
          </button>
        }
      >
        {text}
      </Banner>
    );
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        {s.loading}
      </p>
      {children}
    </div>
  );
}
