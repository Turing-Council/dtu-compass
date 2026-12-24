"use client";

import { CheckIcon, LinkIcon, PlusIcon, SearchIcon, Share2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Banner } from "@/components/banner";
import type { AddAt } from "@/components/compare/add-course";
import { AddButton } from "@/components/plan/add-button";
import type { AddStrings } from "@/components/plan/add-to-plan";
import type { SearchStrings } from "@/components/search-panel";
import { Skeleton } from "@/components/skeleton";
import { toast } from "@/components/toast";
import { buttonVariants } from "@/components/ui/button-variants";
import { SwitchRow } from "@/components/ui/switch-row";
import { useLater } from "@/components/use-later";
import { useSaved } from "@/components/use-saved";
import { addCompare, MAX_COMPARE, readCodes, readCompareHere, readTray, setCompareHere } from "@/lib/compare";
import { compareQuery, showCode, shownPair } from "@/lib/compare-view";
import { countText, fill } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import { savedRows } from "./actions";
import type { Group } from "./model";
import { AddToCompare } from "./row-add";

/** `badge`: the course's code, drawn on the server. */
export type Head = { code: string; badge: ReactNode; title: string; href: string; periods: string[]; stopped: boolean };

export type Comparison = {
  /** The chosen courses the server has, in the order they were chosen. */
  heads: Head[];
  groups: Group[];
  inShort: string | null;
  overlaps: [string, string][];
  /** Codes (or words) in the address that are no course. */
  unknown: string[];
  /** More than four of the codes in the address are courses. */
  tooMany: boolean;
};

/** `head`: the page's title, drawn on the server. `offline`: what a press says that needs the server and has none. */
type Props = Comparison & { head: ReactNode; s: Dict["compare"]; offline: string; search: SearchStrings; plan: AddStrings; prefix: string; tag: string };

const never = () => () => {};
/** False on the server and in the first render: the tray and the saved courses are in the browser. */
const useInBrowser = () => useSyncExternalStore(never, () => true, () => false);

const PAGE = "mx-auto flex w-full max-w-360 flex-col gap-4 px-(--gutter) pt-4 pb-6 lg:gap-6 lg:pt-7 lg:pb-(--page-end)";
/** The label column and four courses from 1024 px; below that two courses side by side. */
const COLUMNS = "grid grid-cols-2 lg:grid-cols-[12.5rem_repeat(4,minmax(0,1fr))]";
const PLACE =
  "tactile flex min-h-42 flex-col items-center justify-center gap-1 rounded-[0.625rem] border border-dashed border-input p-4 text-center hover:bg-card";
/** Two heads on a 320 px phone: the button gives up its icon to keep its words. */
const NARROW_BUTTON = "max-[22.5rem]:px-2 max-[22.5rem]:[&_svg]:hidden";
const TEXT_ACTION = "hit-pad inline-flex items-center gap-1.5 text-button text-link underline-offset-4 hover:underline";

const loadAddCourse = () => import("@/components/compare/add-course").then((m) => ({ default: m.AddCourse }));

export function CompareView({ head, heads, groups, inShort, overlaps, unknown, tooMany, s, offline, search, plan, prefix, tag }: Props) {
  const router = useRouter();
  const inBrowser = useInBrowser();
  const addCourse = useLater(loadAddCourse);
  const codes = heads.map((h) => h.code);
  const differs = useSearchParams().get("differs") === "1";
  const [wanted, setWanted] = useState<string[]>([]);
  const [adding, setAdding] = useState<AddAt | null>(null);
  const [dismissed, setDismissed] = useState("");
  const [copied, setCopied] = useState(false);
  const [said, setSaid] = useState("");
  const [pending, start] = useTransition();
  const top = useRef<HTMLDivElement>(null);
  const focusAfter = useRef<string | null>(null);

  // The list asked for last: until its page is here, the one still shown is behind it, and a press counts from this.
  const newest = useRef<string[] | null>(null);
  useEffect(() => {
    if (!pending) newest.current = null;
  }, [pending]);

  // Back and Forward change the list this browser keeps, as a press does. A link that was just opened does not. The address
  // is read at once: what is drawn next can be older.
  const before = useRef(codes);
  useLayoutEffect(() => {
    before.current = codes;
  }, [codes.join()]); // eslint-disable-line react-hooks/exhaustive-deps -- the codes are what changes
  useEffect(() => {
    const follow = (e: PopStateEvent) => {
      // Without a state it is a place on this page (#main), and Next does not follow it either.
      if (!e.state || !location.pathname.endsWith("/compare")) return;
      const asked = new URLSearchParams(location.search);
      const now = readCodes({ c: asked.getAll("c"), codes: asked.getAll("codes") }).codes;
      if (now.join() === before.current.join()) return;
      before.current = now;
      setCompareHere(now);
    };
    addEventListener("popstate", follow, true);
    return () => removeEventListener("popstate", follow, true);
  }, []);

  const shown = shownPair(wanted, codes);
  const phoneHidden = (i: number) => (shown.includes(codes[i]) ? "" : "max-lg:hidden");

  // Without courses in the address, the ones chosen elsewhere (the tray) are compared.
  const none = codes.length === 0 && unknown.length === 0;
  useEffect(() => {
    if (!none) return;
    const tray = readTray(readCompareHere());
    if (tray.length) router.replace(`${prefix}/compare${compareQuery(tray)}`, { scroll: false });
  }, [none]); // eslint-disable-line react-hooks/exhaustive-deps -- only on arriving at an empty address

  // Words in the address that are no course are said once and then taken out of it.
  const bad = unknown.join();
  useEffect(() => {
    if (bad || tooMany) window.history.replaceState(null, "", window.location.pathname + compareQuery(codes, differs));
  }, [bad, tooMany]); // eslint-disable-line react-hooks/exhaustive-deps -- once per bad address

  // After a course left, the focus goes to the next one's remove button, or to the place that is free now. After one
  // came, only when what was pressed to add it is gone, or when it was picked in a sheet.
  const added = useRef<string | null>(null);
  useEffect(() => {
    const came = added.current;
    added.current = null;
    // A sheet that is still closing does not count: it gives the focus to nothing (add-course.tsx).
    const at = document.activeElement;
    const lost = came !== null && (at === null || at === document.body || at.closest('[data-kind="sheet"]') !== null);
    const next = lost ? came : focusAfter.current;
    if (next === null) return;
    focusAfter.current = null;
    const found = top.current?.querySelectorAll<HTMLElement>(next ? `[data-remove="${next}"]` : "[data-place]");
    [...(found ?? [])].find((el) => el.offsetParent !== null)?.focus();
  }, [codes.join()]); // eslint-disable-line react-hooks/exhaustive-deps -- the codes are what changes

  const latest = () => newest.current ?? codes;
  /** Without a connection Next would load the browser's own error page: say it instead, and change nothing. */
  const online = () => navigator.onLine || (toast({ kind: "problem", text: offline }), false);
  const go = (next: string[]) => {
    newest.current = next;
    setCompareHere(next); // storage blocked: the address still holds them
    const url = `${prefix}/compare${compareQuery(next, differs && next.length > 1)}`;
    // The first course takes the empty page's place: Back to it would only fill it again.
    start(() => router[codes.length ? "push" : "replace"](url, { scroll: false }));
  };
  function add(code: string) {
    const now = latest();
    const { codes: next, full } = addCompare(now, code);
    if (full || next === now || !online()) return;
    added.current = code;
    setWanted(showCode(shownPair(wanted, now), code));
    setSaid(fill(s.added, { code, n: next.length }));
    go(next);
  }
  function remove(code: string) {
    const now = latest();
    const i = now.indexOf(code);
    if (i < 0 || !online()) return;
    const next = now.filter((c) => c !== code);
    focusAfter.current = next[i] ?? next[i - 1] ?? "";
    setSaid(fill(s.removed, { code }));
    go(next);
  }
  function toggle(on: boolean) {
    window.history.replaceState(null, "", window.location.pathname + compareQuery(codes, on));
    setSaid(on ? countText(hidden, s.linesHidden, tag) : "");
  }
  async function copy(share: boolean) {
    const url = window.location.href;
    if (share && navigator.share) {
      await navigator.share({ url, title: s.title }).catch(() => {}); // closing the share sheet is not a failure
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      return setSaid(s.copyFailed);
    }
    setCopied(true);
    setSaid(s.copied);
    setTimeout(() => setCopied(false), 2000);
  }

  const lines = groups.flatMap((g) => g.lines);
  // The campus has a line only when it differs, so it is never one of the hidden lines.
  const hidden = lines.filter((l) => l.same && l.id !== "campus").length;
  const sameForAll = lines.flatMap((l) => (l.same && l.phrase ? [l.phrase] : [])).join(", ");
  const only = differs && codes.length > 1;

  const openAdd = (at: AddAt) => {
    addCourse.setOpen(true);
    setAdding(at);
  };

  const place = (className = "") => (
    <button type="button" data-place aria-haspopup="dialog" {...addCourse.soon} onClick={(e) => openAdd({ element: e.currentTarget })} className={`${PLACE} ${className}`}>
      <PlusIcon aria-hidden strokeWidth={1.75} className="size-5 text-link" />
      <span className="text-button text-link">{s.add}</span>
      <span className="text-detail text-muted-foreground">{s.upTo}</span>
    </button>
  );

  const tools = (className: string) =>
    codes.length > 1 && (
      <div className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-2 ${className}`}>
        <div className="flex min-w-0 flex-col gap-0.5 max-lg:w-full lg:flex-row lg:items-center lg:gap-3">
          <SwitchRow label={s.differs} checked={differs} onCheckedChange={toggle} />
          {only && sameForAll && <p className="text-detail text-muted-foreground">{fill(s.sameForAll, { list: sameForAll })}</p>}
        </div>
        <button type="button" onClick={() => void copy(false)} className={`${TEXT_ACTION} max-lg:hidden`}>
          {copied ? <CheckIcon aria-hidden strokeWidth={1.75} className="size-4" /> : <LinkIcon aria-hidden strokeWidth={1.75} className="size-4" />}
          {copied ? s.copied : s.copy}
        </button>
      </div>
    );

  const problems = unknown.length > 0 && dismissed !== bad;

  return (
    <div ref={top} className={PAGE}>
      {head}

      {tooMany && (
        <Banner tone="warning" role="status" title={s.tooMany}>
          {s.tooManyText}
        </Banner>
      )}
      {overlaps.length > 0 && (
        <Banner tone="warning" role="status" title={s.overlapTitle}>
          {overlaps.map(([a, b]) => fill(s.overlap, { a, b })).join(" ")}
        </Banner>
      )}
      {problems && (
        <Banner tone="warning" role="status" title={unknown.length === 1 ? fill(s.unknown, { code: unknown[0] }) : fill(s.unknownMany, { codes: unknown.slice(0, -1).join(", "), last: unknown[unknown.length - 1] })} onClose={() => setDismissed(bad)} closeLabel={s.close}>
          {s.unknownText}
        </Banner>
      )}

      {codes.length === 0 ? (
        inBrowser && <NothingChosen s={s} search={search} prefix={prefix} tag={tag} onAdd={add} onOpen={openAdd} soon={addCourse.soon} place={place} />
      ) : (
        <>
          {codes.length === 1 && <p className="text-body">{s.oneMore}</p>}
          {codes.length > 1 && inShort && (
            <p className="text-body">
              <strong className="font-semibold">{s.inShort}</strong> {inShort}
            </p>
          )}
          {codes.length > 2 && (
            <div className="flex flex-col gap-2 lg:hidden">
              <p className="text-detail">
                <strong className="font-semibold">{fill(s.showing, { n: codes.length })}</strong> <span className="text-muted-foreground">{s.howToSwitch}</span>
              </p>
              <div role="group" aria-label={s.chosenCourses} className="flex flex-wrap gap-1.5">
                {codes.map((code) => {
                  const on = shown.includes(code);
                  return (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setWanted(showCode(shown, code))}
                      className={`tactile inline-flex h-11 items-center gap-1.5 rounded-md border bg-field px-3.5 text-detail ${on ? "border-primary font-semibold text-link" : "border-input font-medium"}`}
                    >
                      {code}
                      {on && <CheckIcon aria-hidden strokeWidth={1.75} className="size-4" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {tools("max-lg:hidden")}

          <div className="flex flex-col">
            {/* The heads stay at the top while the lines scroll under them; not on a short screen, where they would fill it. */}
            <div className={`top-0 z-20 bg-background [@media(min-height:37.5rem)]:sticky ${COLUMNS}`}>
              <div className="max-lg:hidden" />
              {heads.map((h, i) => (
                <div key={h.code} className={`flex min-w-0 flex-col items-start gap-2.5 bg-card pt-2.5 pr-2 pb-4 pl-4 ${phoneHidden(i)}`}>
                  <div className="flex w-full min-w-0 grow flex-col gap-1.5 pb-2.5">
                    <div className="flex items-center justify-between gap-2">
                      {h.badge}
                      <button type="button" data-remove={h.code} aria-label={fill(s.remove, { code: h.code })} onClick={() => remove(h.code)} className="tactile-sm inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-muted lg:size-9">
                        <XIcon aria-hidden strokeWidth={1.75} className="size-5" />
                      </button>
                    </div>
                    <Link prefetch={false} href={h.href} className="pr-2 text-course hyphens-auto [overflow-wrap:anywhere] underline-offset-4 hover:underline max-[22.5rem]:text-body max-[22.5rem]:font-semibold">
                      {h.title}
                    </Link>
                  </div>
                  <AddButton course={h} s={plan} tag={tag} prefix={prefix} gone={h.stopped} named className={() => `${buttonVariants({ variant: "secondary", size: "sm" })} ${NARROW_BUTTON}`} />
                </div>
              ))}
              {Array.from({ length: MAX_COMPARE - codes.length }, (_, i) => (
                // A phone has one free place, beside a lone course; with two or more the button below does it.
                <div key={i} className={`flex ${i === 0 && codes.length === 1 ? "" : "max-lg:hidden"}`}>
                  {place("w-full")}
                </div>
              ))}
            </div>
            {codes.length > 1 && codes.length < MAX_COMPARE && (
              <button type="button" data-place aria-haspopup="dialog" {...addCourse.soon} onClick={(e) => openAdd({ element: e.currentTarget })} className={`${buttonVariants({ variant: "secondary" })} mt-3 h-(--control-lg) lg:hidden`}>
                <PlusIcon aria-hidden strokeWidth={1.75} />
                {s.add}
              </button>
            )}
            {tools("pt-4 lg:hidden")}

            {groups.map((g) => {
              const visible = g.lines.filter((l) => (l.id === "campus" ? !l.same && codes.length > 1 : !(only && l.same)));
              if (visible.length === 0) return null;
              return (
                <section key={g.id}>
                  <h2 id={`compare-${g.id}`} className="pt-6 pb-2 text-card-title lg:pt-7 lg:pb-3">
                    {g.title}
                  </h2>
                  <div role="table" aria-labelledby={`compare-${g.id}`}>
                    <div role="row" className="sr-only">
                      <span role="columnheader" />
                      {codes.map((code, i) => (
                        <span key={code} role="columnheader" className={phoneHidden(i)}>
                          {code}
                        </span>
                      ))}
                    </div>
                    {visible.map((l) => (
                      <div key={l.id} role="row" className={`border-t max-lg:bg-card max-lg:pt-3 max-lg:pb-1 ${COLUMNS}`}>
                        <div role="rowheader" className="flex justify-between gap-2 max-lg:col-span-2 max-lg:px-4 lg:flex-col lg:justify-start lg:gap-0.5 lg:pt-4 lg:pr-3 lg:pb-3.5">
                          <span className="text-small font-semibold text-muted-foreground lg:text-detail lg:text-foreground">{l.label}</span>
                          {l.note && <span className="text-small text-muted-foreground">{l.note}</span>}
                        </div>
                        {l.cells.map((cell, i) => (
                          <div key={codes[i]} role="cell" className={`flex min-h-14 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3 [overflow-wrap:anywhere] lg:bg-card ${phoneHidden(i)}`}>
                            {cell}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>

          <button type="button" onClick={() => void copy(true)} className={`${TEXT_ACTION} self-start lg:hidden`}>
            {copied ? <CheckIcon aria-hidden strokeWidth={1.75} className="size-4" /> : <Share2Icon aria-hidden strokeWidth={1.75} className="size-4" />}
            {copied ? s.copied : s.share}
          </button>
        </>
      )}

      <p aria-live="polite" className="sr-only">
        {said}
      </p>
      {addCourse.Part && <addCourse.Part at={adding} onClose={() => setAdding(null)} pick={{ has: codes, onPick: add, all: true }} s={search} prefix={prefix} closeLabel={s.close} />}
      {addCourse.problem}
    </div>
  );
}

/** No course chosen yet: a field, four free places and the first saved courses. */
function NothingChosen({ s, search, prefix, tag, onAdd, onOpen, soon, place }: { s: Dict["compare"]; search: SearchStrings; prefix: string; tag: string; onAdd: (code: string) => void; onOpen: (at: AddAt) => void; /** Fetches the panel when the field is reached. */ soon: { onPointerEnter: () => void; onFocus: () => void }; place: (className?: string) => ReactNode }) {
  const saved = useSaved();
  const [rows, setRows] = useState<{ key: string; rows: ReactNode } | null>(null);
  const key = saved.slice(0, 12).join();
  useEffect(() => {
    if (!key) return;
    let current = true;
    savedRows(key.split(","))
      .catch(() => null)
      .then((r) => current && setRows({ key, rows: r }));
    return () => {
      current = false;
    };
  }, [key]);
  const list = rows?.rows;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        {...soon}
        onClick={(e) => onOpen({ element: e.currentTarget, over: true })}
        onKeyDown={(e) => {
          if (e.key.length !== 1 || e.key === " " || e.metaKey || e.ctrlKey || e.altKey) return;
          e.preventDefault();
          onOpen({ element: e.currentTarget, over: true, text: e.key });
        }}
        className="flex h-(--control-lg) w-full max-w-160 cursor-text items-center gap-3 rounded-md border border-input bg-field px-4 text-left text-control-lg text-muted-foreground"
      >
        <SearchIcon aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />
        {search.add.field}
      </button>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
        {place()}
        {place()}
        {place("max-lg:hidden")}
        {place("max-lg:hidden")}
      </div>
      {saved.length > 0 && list !== null && !(Array.isArray(list) && list.length === 0) && (
        <section className="flex flex-col gap-3" aria-labelledby="from-saved">
          <div className="flex items-center justify-between gap-3">
            <h2 id="from-saved" className="text-card-title">
              {s.fromSaved}
            </h2>
            <Link href={`${prefix}/saved`} className="hit-pad shrink-0 text-button text-link underline-offset-4 hover:underline">
              {fill(s.seeAll, { n: saved.length.toLocaleString(tag) })}
            </Link>
          </div>
          {list === undefined ? (
            <Skeleton of="row" />
          ) : (
            <div className="lg:rounded-xl lg:border lg:bg-card lg:pt-3 lg:pb-2">
              <div aria-hidden className="hidden justify-end gap-3.5 px-5 text-tiny text-muted-foreground lg:flex">
                <span className="w-19">{search.workload}</span>
                <span className="w-24 text-right">{search.average}</span>
                <span className="w-18" />
              </div>
              <ul className="max-lg:flex max-lg:flex-col max-lg:gap-2 lg:[&>li]:border-b-0">
                <AddToCompare value={onAdd}>{list}</AddToCompare>
              </ul>
            </div>
          )}
        </section>
      )}
    </>
  );
}
