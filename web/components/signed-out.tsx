"use client";

import { signInUrl } from "@/lib/call-tool";

/**
 * What a page says when a signed-in call answers 401: the session ended while the page was open, so trying again can't work. It
 * stands where that page says that something failed, in a line, a banner or a message (toast.ts). `s`: any words with SIGNED_OUT
 * of lib/i18n.ts in them. `to`: where signing in leads back to, this page unless given.
 */
export function SignedOut({ s, to }: { s: Record<"signedOutNow" | "signInAgain", string>; to?: string }) {
  return (
    <>
      {s.signedOutNow}{" "}
      <a href={signInUrl(to)} className="hit-pad rounded-xs font-semibold whitespace-nowrap underline underline-offset-4 hover:no-underline">
        {s.signInAgain}
      </a>
    </>
  );
}
