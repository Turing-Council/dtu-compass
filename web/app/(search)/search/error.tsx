"use client";

import { useEffect, useSyncExternalStore } from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { useErrorLang } from "@/components/error-message";
import { Signal } from "@/components/signal";

// Not in lib/i18n.ts: importing the dictionaries would ship every string to the client for one error state.
const TEXT = {
  en: { title: "We couldn’t load the courses", hint: "This is on our side and usually takes less than a minute.", again: "Try again", field: "Search courses", placeholder: "Course code, name, or describe it", search: "Search", clear: "Clear the field" },
  da: { title: "Vi kunne ikke hente kurserne", hint: "Fejlen er hos os, og det tager som regel under et minut.", again: "Prøv igen", field: "Søg efter kurser", placeholder: "Kursusnummer, navn eller beskriv det", search: "Søg", clear: "Ryd feltet" },
};
const noop = () => () => {};
const readWords = () => new URLSearchParams(location.search).get("q") ?? "";

/** The catalogue did not answer: a 500 with `no-store`, so the CDN never keeps it. The field keeps the words, and "Try again" asks for the same address. */
export default function SearchError({ error }: { error: unknown }) {
  const lang = useErrorLang();
  const t = TEXT[lang];
  const words = useSyncExternalStore(noop, readWords, () => "");
  useEffect(() => void import("@/lib/report-error").then((m) => m.reportError(error)), [error]);
  return (
    <div className="mx-auto flex w-full max-w-[calc(var(--container-content)+2*var(--gutter))] flex-col px-(--gutter) pt-4 pb-(--page-end) lg:pt-7">
      <title>{`${t.title} · DTU Compass`}</title>
      <form action={lang === "da" ? "/da/search" : "/search"} method="get" role="search" className="flex h-12.5 items-center gap-3 rounded-md border border-input bg-field pr-1 pl-4 focus-within:border-primary focus-within:ring-3 focus-within:ring-ring-halo lg:h-(--control-lg)">
        <SearchIcon aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-muted-foreground" />
        <input key={words} type="search" name="q" defaultValue={words} aria-label={t.field} placeholder={t.placeholder} autoComplete="off" enterKeyHint="search" maxLength={500} className="peer h-full min-w-0 flex-1 bg-transparent text-control-lg placeholder:text-muted-foreground focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden" />
        <button
          type="button"
          aria-label={t.clear}
          onClick={(e) => {
            const input = e.currentTarget.form!.elements.namedItem("q") as HTMLInputElement;
            input.value = "";
            input.focus();
          }}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-md peer-placeholder-shown:hidden hover:bg-muted lg:size-10"
        >
          <XIcon aria-hidden strokeWidth={1.75} className="size-5" />
        </button>
        <button type="submit" className="tactile h-10 shrink-0 rounded-md bg-primary px-4 text-button text-primary-foreground hover:bg-primary-hover max-lg:hidden">
          {t.search}
        </button>
      </form>
      <div role="alert" className="flex flex-col items-center gap-2 pt-16 pb-24 text-center lg:pt-12 lg:pb-32">
        <Signal kind="problem" />
        <h1 className="text-section">{t.title}</h1>
        <p className="text-body text-muted-foreground">{t.hint}</p>
        {/* A plain reload: it asks the server again and needs no client router. */}
        <a href="" className="tactile mt-2.5 inline-flex h-(--control-md) items-center justify-center rounded-md border px-4 text-button max-lg:border-primary max-lg:bg-primary max-lg:text-primary-foreground lg:border-input lg:bg-field lg:hover:bg-muted">
          {t.again}
        </a>
      </div>
    </div>
  );
}
