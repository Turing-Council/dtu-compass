"use client";

import { useEffect, useSyncExternalStore } from "react";
// The root layout is not rendered here: this brings the tokens (light/dark) and base styles.
import "./globals.css";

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
    <html lang={l}>
      <body>
        <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <title>{`${h1} · DTU Compass`}</title>
          <h1 className="text-h1">{h1}</h1>
          <p className="mt-3 text-muted-foreground">{body}</p>
          <div className="mt-6 flex gap-6 text-link underline">
            <button onClick={reset} className="cursor-pointer underline">
              {retry}
            </button>
            <a href={l === "da" ? "/da" : "/"}>{home}</a>
          </div>
        </main>
      </body>
    </html>
  );
}
