"use client";

import dynamic from "next/dynamic";
import { SearchIcon, XIcon } from "lucide-react";
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { type Chosen, CompassIsland, type CompassLiveProps } from "@/components/compass/island";
import { NeedleText } from "@/components/compass/needle-text";
import { WIDE } from "@/components/motion/use-media";
import { type SearchStrings, useSearchPanel } from "@/components/search-panel";
import { buttonVariants } from "@/components/ui/button-variants";
import { needleCourse } from "@/app/(home)/actions";

// Below 1024 px the field opens the search window over the whole screen; its own chunk (PERF-03).
const Palette = dynamic(() => import("@/components/command-palette"), { ssr: false });
const prefetch = () => void import("@/components/command-palette").catch(() => {});
const isWide = () => matchMedia(WIDE).matches;

const FIELD = "home-search";
const REST_MS = 150; // the pointer crosses many dots on its way

type Needle = { code: string; title: string; when: string; work: ReactNode; numbers: ReactNode };
export type HeroProps = {
  /** The texts over the field, drawn on the server. */
  head: ReactNode;
  legend: ReactNode;
  /** The server's pictures of the compass (CompassStills). */
  stills: ReactNode;
  /** Null when there is nothing to draw: the search stands alone. */
  compass: (Pick<CompassLiveProps, "pack" | "departments" | "limits" | "strings" | "titlesHref" | "tag"> & { needle: Needle }) | null;
  s: SearchStrings;
  t: { search: string; narrow: string; pointsAt: string; try: string; or: string };
  /** "/da" or "". */
  base: string;
};

/**
 * The top of the home page: the search field, the compass and the card that says what its needle points at (SRCH-01,
 * ADR-012). While you type, the panel takes the card's place, the compass marks the ten best matches and its needle points
 * at the first. The form is a plain GET form, and the server draws all of this once, so it works before the scripts run.
 */
export function HomeHero({ head, legend, stills, compass, s, t, base }: HeroProps) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [window_, setWindow] = useState<"none" | "open" | "closed">("none");
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [known, setKnown] = useState<Record<string, Omit<Needle, "title" | "code"> | null>>({});
  const search = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const { field, submit, panel, codes } = useSearchPanel({ id: FIELD, text, setText, s, prefix: base, page: true });

  // A press beside the search closes it when nothing is typed. With words in it the results stay, and so do their marks.
  useEffect(() => {
    if (!open || text) return;
    const outside = (e: Event) => {
      if (!search.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open, text]);

  const rest = compass?.needle;
  const code = chosen?.code ?? rest?.code;
  const other = !!code && code !== rest?.code;
  useEffect(() => {
    if (!other || code in known) return;
    let live = true;
    const ask = setTimeout(() => {
      void needleCourse(code)
        .catch(() => null)
        .then((c) => live && setKnown((k) => ({ ...k, [code]: c })));
    }, REST_MS);
    return () => {
      live = false;
      clearTimeout(ask);
    };
  }, [other, code, known]);
  const shown = other ? { title: chosen?.title ?? null, ...known[code] } : rest;

  const example = (words: string, after = "") => (
    <a
      href={`${base}/search?q=${encodeURIComponent(words)}`}
      onClick={(e: MouseEvent) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        setText(words);
        setOpen(true);
        input.current?.focus();
      }}
      className="inline-flex min-h-6 items-center font-semibold text-link hover:underline"
    >
      {words}
      {after}
    </a>
  );
  const results = open ? codes : [];

  return (
    <div className="relative mx-auto flex w-full flex-col max-w-[calc(var(--container-content)+2*var(--gutter))] lg:min-h-153">
      <div className="px-(--gutter) pt-4 pb-5 lg:pt-10 lg:pb-7">
        <div className="flex flex-col gap-3 lg:w-115 min-[85rem]:w-138">
          {head}
          <div ref={search}>
            <form action={`${base}/search`} method="get" role="search" onSubmit={submit}>
              <div className="flex h-(--control-hero) items-center gap-3 rounded-xl border border-input bg-field pr-1 pl-5 shadow-low focus-within:border-primary focus-within:ring-3 focus-within:ring-ring-halo lg:pr-2">
                <SearchIcon aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-muted-foreground" />
                <span className="relative flex h-full min-w-0 flex-1 items-center">
                  {/* The box around it shows the focus (border and halo). */}
                  <input
                    {...field}
                    role="combobox"
                    aria-expanded={open && field["aria-expanded"]}
                    aria-controls={open ? field["aria-controls"] : undefined}
                    aria-activedescendant={open ? field["aria-activedescendant"] : undefined}
                    ref={input}
                    type="search"
                    name="q"
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      if (isWide()) setOpen(true);
                    }}
                    onPointerEnter={() => !isWide() && prefetch()}
                    onFocus={() => isWide() && setOpen(true)}
                    onClick={(e) => {
                      if (isWide()) return setOpen(true);
                      e.currentTarget.blur(); // the window has the field now, and closing it must not open the keyboard again
                      setWindow("open");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        if (text) setText("");
                        else setOpen(false);
                      } else if (isWide()) {
                        setOpen(true);
                        field.onKeyDown(e);
                      }
                    }}
                    aria-label={s.title}
                    placeholder=" "
                    autoComplete="off"
                    enterKeyHint="search"
                    maxLength={500}
                    className="peer h-full w-full min-w-0 bg-transparent text-control-lg focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
                  />
                  {/* One of three lengths, chosen by the width before any script runs. */}
                  <span aria-hidden className="pointer-events-none absolute inset-0 hidden items-center text-control-lg text-muted-foreground peer-placeholder-shown:flex">
                    <span className="truncate max-lg:hidden">{s.placeholder}</span>
                    <span className="truncate max-[22.4375rem]:hidden lg:hidden">{s.placeholderShort}</span>
                    <span className="truncate min-[22.5rem]:hidden">{t.narrow}</span>
                  </span>
                </span>
                {text && (
                  <button
                    type="button"
                    aria-label={s.clearField}
                    onClick={() => {
                      setText("");
                      input.current?.focus();
                    }}
                    className="tactile-sm hit-pad inline-flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-muted"
                  >
                    <XIcon aria-hidden strokeWidth={1.75} className="size-5" />
                  </button>
                )}
                <button type="submit" className={buttonVariants({ size: "lg" })}>
                  {t.search}
                </button>
              </div>
            </form>
            {open && <div className="mt-3 border-t max-lg:hidden">{panel}</div>}
          </div>
          <div className={open ? "lg:hidden" : undefined}>
            <p className="-my-0.5 flex flex-wrap items-center gap-x-1 text-detail text-muted-foreground max-lg:hidden">
              {t.try} {example("02451", ",")} {example(s.examples[0])} {t.or} {example(s.examples[3])}
            </p>
            {compass && code && (
              <NeedleText lead={t.pointsAt} code={code} title={shown?.title ?? null} when={shown?.when} work={shown?.work} href={`${base}/course/${code}`} className="lg:mt-8.5">
                {shown?.numbers}
              </NeedleText>
            )}
          </div>
        </div>
      </div>
      {compass && (
        // First on a phone, over the words. The dial turns as you scroll and moves down behind the edge of the section.
        <div className="max-lg:order-first">
          <div className="max-lg:relative max-lg:left-1/2 max-lg:w-97.5 max-lg:-translate-x-1/2 overflow-clip min-[26rem]:max-lg:mask-x-from-88% lg:absolute lg:top-3 lg:right-[min(0px,calc((100vw-80rem)*0.04))] lg:w-[min(41.25rem,calc(41vw+7.2rem))] lg:overflow-visible min-[85rem]:top-0">
            <CompassIsland
              pack={compass.pack}
              departments={compass.departments}
              limits={compass.limits}
              strings={compass.strings}
              titlesHref={compass.titlesHref}
              tag={compass.tag}
              best={results[0] ?? rest!.code}
              results={results}
              courseHref={`${base}/course/`}
              onChoose={setChosen}
            >
              {stills}
            </CompassIsland>
          </div>
          {legend}
        </div>
      )}
      {window_ !== "none" && <Palette open={window_ === "open"} onOpenChange={(on) => setWindow(on ? "open" : "closed")} origin={null} prefix={base} s={s} />}
    </div>
  );
}
