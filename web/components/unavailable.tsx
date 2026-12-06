"use client";

import { useEffect, useSyncExternalStore } from "react";
import { EmptyState } from "@/components/empty-state";
// Spelled out, not `buttonVariants`: this boundary loads on every route and `cva` in it costs every route ~1 KB gzip (PERF-03). Same look as the lg pills.
const P = "inline-flex h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full border px-5 text-body font-medium transition-[transform,background-color] duration-150 ease-out active:scale-[0.97]";

// Not in lib/i18n.ts: importing the dictionaries would ship every string to the client for one error state.
const TEXT = {
  en: {
    eyebrow: "Temporarily unavailable",
    h1: "The course catalogue is not available right now",
    body: "It may be loading or updating, which usually takes less than a minute. Nothing is wrong on your side.",
    retry: "Try again",
    home: "Front page",
  },
  da: {
    eyebrow: "Midlertidigt utilgængelig",
    h1: "Kursuskataloget er ikke tilgængeligt lige nu",
    body: "Det indlæses eller opdateres måske, og det tager som regel under et minut. Der er ikke noget galt hos dig.",
    retry: "Prøv igen",
    home: "Forside",
  },
};
const noop = () => () => {};
// The error boundary is a client component and can't read request headers: take the language from <html lang>.
const lang = () => (document.documentElement.lang === "da" ? "da" : "en");

/** Calm state when the catalogue isn't available, rendered by the route error boundaries (error.tsx). Reports `error` (OPS-03). */
export function Unavailable({ error }: { error: unknown }) {
  const l = useSyncExternalStore(noop, lang, () => "en" as const);
  const t = TEXT[l];
  // Lazy: lib/report-error stays out of the root bundle (PERF-03).
  useEffect(() => void import("@/lib/report-error").then((m) => m.reportError(error)), [error]);
  return (
    <EmptyState
      eyebrow={t.eyebrow}
      title={t.h1}
      actions={
        <>
          {/* A plain reload: retries the server render without any client router code. */}
          <a href="" className={`${P} border-transparent bg-primary text-primary-foreground hover:bg-primary/90`}>
            {t.retry}
          </a>
          <a href={l === "da" ? "/da" : "/"} className={`${P} glass border-border-strong text-foreground hover:bg-glass-hover`}>
            {t.home}
          </a>
        </>
      }
    >
      {/* The error boundary's render carries no route metadata, so name the document here (React hoists it to <head>). */}
      <title>{`${t.eyebrow} · DTU Compass`}</title>
      <p>{t.body}</p>
    </EmptyState>
  );
}
