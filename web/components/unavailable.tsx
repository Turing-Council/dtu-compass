"use client";

import { useEffect, useSyncExternalStore } from "react";

// Not in lib/i18n.ts: importing the dictionaries would ship every string to the client for one error state.
const TEXT = {
  en: {
    eyebrow: "Temporarily unavailable",
    h1: "The course catalogue is not available right now",
    body: "It may be loading or updating, which usually takes less than a minute. Nothing is wrong on your side.",
    retry: "Try again",
  },
  da: {
    eyebrow: "Midlertidigt utilgængelig",
    h1: "Kursuskataloget er ikke tilgængeligt lige nu",
    body: "Det indlæses eller opdateres måske, og det tager som regel under et minut. Der er ikke noget galt hos dig.",
    retry: "Prøv igen",
  },
};
const noop = () => () => {};
// The error boundary is a client component and can't read request headers: take the language from <html lang>.
const lang = () => (document.documentElement.lang === "da" ? "da" : "en");

/** Calm state when the catalogue isn't available, rendered by the error boundaries (error.tsx, global-error.tsx). Reports `error` (OPS-03). */
export function Unavailable({ error }: { error: unknown }) {
  const l = useSyncExternalStore(noop, lang, () => "en" as const);
  const t = TEXT[l];
  // Lazy: lib/report-error stays out of the root bundle (PERF-03).
  useEffect(() => void import("@/lib/report-error").then((m) => m.reportError(error)), [error]);
  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-14 sm:px-6">
      {/* The error boundary's render carries no route metadata, so name the document here (React hoists it to <head>). */}
      <title>{`${t.eyebrow} · DTU Compass`}</title>
      <p className="label-mono text-muted-foreground">{t.eyebrow}</p>
      <h1 className="mt-3 text-h1">{t.h1}</h1>
      <p className="mt-3 max-w-prose text-muted-foreground">{t.body}</p>
      {/* A plain reload: retries the server render without any client router code. */}
      <a href="" className="mt-6 inline-block text-link underline">
        {t.retry}
      </a>
    </div>
  );
}
