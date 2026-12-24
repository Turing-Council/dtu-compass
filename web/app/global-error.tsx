"use client";

import { useEffect, useSyncExternalStore } from "react";
// The root layout is not rendered here: this brings the tokens (light/dark) and base styles.
import "./globals.css";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button-variants";

// Not in lib/i18n.ts: importing the dictionaries would ship every string to the client for one error state.
const TEXT = {
  en: ["Something went wrong", "Nothing is wrong on your side.", "Try again", "Front page"],
  da: ["Noget gik galt", "Der er ikke noget galt hos dig.", "Prøv igen", "Forside"],
};
const noop = () => () => {};
// No layout, so no <html lang> to read: the URL says it (`/da/…` is Danish, proxy.ts).
const lang = () => (/^\/da(\/|$)/.test(location.pathname) ? "da" : "en");

/** Last resort when the root layout itself fails: replaces Next's raw built-in error page. Reports `error` (OPS-03, #138). */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const l = useSyncExternalStore(noop, lang, () => "en" as const);
  const [h1, body, retry, home] = TEXT[l];
  // Lazy: lib/report-error stays out of the root bundle (PERF-03). It skips digest errors (already captured server-side).
  useEffect(() => void import("@/lib/report-error").then((m) => m.reportError(error)), [error]);
  return (
    <html lang={l} className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <title>{`${h1} · DTU Compass`}</title>
        <EmptyState
          page
          eyebrow="DTU Compass"
          title={h1}
          actions={
            <>
              <button onClick={reset} className={`${buttonVariants({ size: "lg" })} cursor-pointer`}>
                {retry}
              </button>
              <a href={l === "da" ? "/da" : "/"} className={buttonVariants({ variant: "secondary", size: "lg" })}>
                {home}
              </a>
            </>
          }
        >
          <p>{body}</p>
        </EmptyState>
      </body>
    </html>
  );
}
