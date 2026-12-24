"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Logo } from "@/components/compass-mark";

// Not in lib/i18n.ts: importing the dictionaries would ship every string to the client for one error state.
const TEXT = {
  en: {
    unavailable: ["DTU Compass is not available right now", "It may be updating, which usually takes less than a minute. Nothing is wrong on your side."],
    broken: ["Something went wrong", "The page stopped working. Nothing is wrong on your side."],
    again: "Try again",
    home: "Front page",
  },
  da: {
    unavailable: ["DTU Compass er ikke tilgængelig lige nu", "Siden bliver måske opdateret, og det tager som regel under et minut. Der er ikke noget galt hos dig."],
    broken: ["Noget gik galt", "Siden holdt op med at virke. Der er ikke noget galt hos dig."],
    again: "Prøv igen",
    home: "Forside",
  },
};
const noop = () => () => {};
// The error boundaries are client code and can't read request headers. The page says its language; when the root layout
// itself failed there is no <html lang>, but the address says it (`/da/…` is Danish, proxy.ts).
const readLang = () => (document.documentElement.lang === "da" || /^\/da(\/|$)/.test(location.pathname) ? "da" : "en");
export const useErrorLang = () => useSyncExternalStore(noop, readLang, () => "en" as const);

/**
 * What an error page says, with one way out: the same address again. `unavailable` stands between the header and the
 * footer, `broken` is alone on the page and brings the logo. Reports `error` (OPS-03). It loads on every route, so it is
 * plain markup: no icons, no `cva`, no router (PERF-03).
 */
export function ErrorMessage({ kind, error }: { kind: "unavailable" | "broken"; error: unknown }) {
  const lang = useErrorLang();
  const t = TEXT[lang];
  const [title, text] = t[kind];
  const [loading, setLoading] = useState(false);
  // Lazy: lib/report-error stays out of the root bundle (PERF-03). It skips errors with a digest (the server sent those).
  useEffect(() => void import("@/lib/report-error").then((m) => m.reportError(error)), [error]);
  return (
    <div className="mx-auto flex w-full max-w-[calc(35rem+2*var(--gutter))] flex-col items-center gap-4 px-(--gutter) pt-16 pb-10 text-center lg:pt-20 lg:pb-18">
      {/* The error boundary's render carries no route metadata, so name the document here (React hoists it to <head>). */}
      <title>{`${title} · DTU Compass`}</title>
      {kind === "broken" && (
        <a href={lang === "da" ? "/da" : "/"} className="mb-4 rounded-xs">
          <span className="sr-only">{t.home}: </span>
          <Logo />
        </a>
      )}
      <h1 className="max-w-130 font-heading text-title text-balance">{title}</h1>
      <p className="text-body text-pretty text-muted-foreground">{text}</p>
      {/* A plain reload: it asks the server again and needs no client router. */}
      <a
        href=""
        onClick={() => setLoading(true)}
        aria-busy={loading || undefined}
        className="tactile mt-2 inline-flex h-(--control-lg) items-center justify-center gap-2 rounded-md bg-primary px-6 text-button text-primary-foreground hover:bg-primary-hover max-lg:w-full"
      >
        {loading && <span aria-hidden className="size-5 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none" />}
        {t.again}
      </a>
    </div>
  );
}
