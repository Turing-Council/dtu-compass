"use client";

import { type ReactElement, type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { fill, termName } from "@/app/(site)/plan/shared";
import { buttonVariants } from "@/components/ui/button-variants";
import { addCompare, readTray } from "@/lib/compare";
import { applyIntent, BASKET_KEY, basketCodes, type Pair, withBasketCode } from "@/lib/explore";
import { addCourse, current, loadStore, nextOfferedTerm, saveStore } from "@/lib/plan";
import { readState, searchHref, type SearchState } from "@/lib/search-params";
import { interpret, personalRows } from "./actions";

const TRAY_KEY = "compare";
const DEBOUNCE_MS = 250; // T10: short enough to feel live; the field shows a spinner from the first keystroke

const record = (sp: URLSearchParams) => {
  const out: Record<string, string[]> = {};
  for (const [k, v] of sp) (out[k] ??= []).push(v);
  return out;
};
const stateOf = (query: string): SearchState => readState(record(new URLSearchParams(query)));
/** A URL's query in URLSearchParams' own encoding, to compare with useSearchParams(). */
const queryOf = (url: string) => new URLSearchParams(url.split("?")[1] ?? "").toString();
const quote = (words: string[]) => words.map((w) => `“${w}”`).join(", ");

/**
 * + Plan / + Compare show what is already in the active plan or the compare tray as done, without the pulse ("still");
 * a course taken out goes back to "+". Run after anything that renders cards (navigation, tray, personal rows).
 */
function markDone() {
  const { store } = loadStore(localStorage);
  const active = store.plans.find((p) => p.id === store.active);
  const inPlan = new Set(active ? current(active).items.map((i) => i.code) : []);
  const tray = readTray(localStorage.getItem(TRAY_KEY));
  for (const a of document.querySelectorAll<HTMLElement>("a[data-plan], a[data-compare]")) {
    if (a.dataset.plan ? inPlan.has(a.dataset.plan) : tray.includes(a.dataset.compare ?? "")) a.dataset.done ??= "still";
    else delete a.dataset.done;
  }
}

/**
 * The live part of Explore (I-4). It works on the server-rendered GET form (#search-form) rather than replacing it:
 * - the intent box: typing (debounced) or Enter reads the sentence with parse_search_intent and puts the filters it
 *   found in the URL as chips, the topic as `q` (the student's own words stay in the box); the results re-render
 *   through the router, so nothing reloads and the page keeps its place;
 * - filter, sort and number changes go to the URL the same way, and the form follows the URL afterwards;
 * - + Plan adds the course to the active local plan in the next term it runs (lib/plan.ts, as the course page does);
 *   + Compare fills the compare tray (localStorage, kept across visits); More like this also saves to the basket.
 * Untrusted text from the API (`_untrusted` fields) is only ever rendered as React text.
 */
export default function ExploreIsland({ s, locale }: { s: Record<string, string>; locale: "en" | "da" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  // Typed words waiting for the debounce or for parse_search_intent (before the navigation's own `pending`).
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState<{ read: string[]; unused: string[]; plan: boolean } | null>(null);
  const [status, setStatus] = useState<ReactNode>(null);
  const [tray, setTray] = useState<string[]>([]);
  const [lift, setLift] = useState(0);
  const fromText = useRef<Pair[]>([]);
  const latest = useRef(0);
  // The state of the last navigation we started. `location` and useSearchParams() only change when a navigation
  // commits, so two quick changes built on them would drop the first; ours are remembered until they land.
  const wanted = useRef<SearchState | null>(null);
  const ours = useRef(new Set<string>());
  // The filter control the student last changed: if its "More filters" disclosure re-renders closed, it is reopened.
  const changed = useRef<HTMLElement | null>(null);
  const prefix = locale === "da" ? "/da" : "";

  useEffect(() => {
    setTray(readTray(localStorage.getItem(TRAY_KEY))); // eslint-disable-line react-hooks/set-state-in-effect -- storage is readable only after hydration
    // Live: from now on a ticked filter's ✓ fades in (server-rendered ticks never animate).
    document.getElementById("search-form")?.setAttribute("data-live", "");
  }, []);

  // While the next results load, the old ones stay in place, dimmed: no skeleton, no jump.
  useEffect(() => {
    const results = document.getElementById("results");
    results?.setAttribute("aria-busy", String(pending));
    results?.toggleAttribute("data-pending", pending);
  }, [pending]);
  // The field's magnifier becomes a spinner while words are read or results load (IconSwap in page.tsx).
  useEffect(() => {
    document.querySelector("#search-form label .icon-swap")?.toggleAttribute("data-on", pending || reading);
  }, [pending, reading]);

  // The form follows the URL after a soft navigation (its fields are uncontrolled server markup).
  const query = params.toString();
  useEffect(() => {
    // One of ours landing: keep the newer state we may already want. Anything else (a chip link, Back) wins.
    if (ours.current.has(query)) {
      ours.current.delete(query);
      // Clearing the last filter inside "More filters" re-renders it closed (its server `open`): keep it open, focus kept.
      const el = changed.current;
      const box = el?.isConnected ? el.closest("details") : null;
      if (el && box && !box.open) {
        box.open = true;
        el.focus({ preventScroll: true });
      }
    } else {
      ours.current.clear();
      wanted.current = stateOf(query);
    }
    const form = document.getElementById("search-form");
    if (!(form instanceof HTMLFormElement)) return;
    const st = wanted.current ?? stateOf(query);
    for (const el of Array.from(form.elements)) {
      if (el instanceof HTMLInputElement && el.type === "checkbox") el.checked = st[el.name]?.includes(el.value) ?? false;
      else if (el instanceof HTMLSelectElement && el.name) el.value = st[el.name]?.[0] ?? el.dataset.default ?? "";
      else if (el instanceof HTMLInputElement && el.type === "number") el.value = st[el.name]?.[0] ?? "";
      else if (el instanceof HTMLInputElement && el.name === "q" && document.activeElement !== el) el.value = st.q?.[0] ?? "";
    }
  }, [query]);

  useEffect(() => {
    const form = document.getElementById("search-form");
    const box = document.getElementById("explore-q");
    if (!(form instanceof HTMLFormElement) || !(box instanceof HTMLInputElement)) return;
    const stateNow = () => structuredClone(wanted.current ?? stateOf(location.search));
    const go = (state: SearchState, push = false) => {
      const url = prefix + searchHref({}, { ...state, cursor: [] });
      wanted.current = state;
      ours.current.add(queryOf(url));
      startTransition(() => (push ? router.push(url, { scroll: false }) : router.replace(url, { scroll: false })));
    };

    async function read(text: string) {
      const id = ++latest.current;
      changed.current = null; // typing isn't a filter control
      setReading(true);
      try {
        await understand(text, id);
      } finally {
        if (id === latest.current) setReading(false);
      }
    }
    async function understand(text: string, id: number) {
      if (!text.trim()) {
        const { state } = applyIntent(stateNow(), fromText.current, { query: null, chips: [] });
        fromText.current = [];
        setNote(null);
        return go(state);
      }
      const res = await interpret(text);
      if (id !== latest.current) return; // a newer sentence is on its way
      const st = stateNow(); // after the await: filter changes made meanwhile are kept
      if (!res) {
        setNote(null);
        return go({ ...st, q: [text.trim()] });
      }
      const next = applyIntent(st, fromText.current, res);
      fromText.current = next.fromText;
      setNote(res.chips.length || res.unmatched.length || res.needsPlan ? { read: res.chips.map((c) => c.text), unused: res.unmatched, plan: res.needsPlan } : null);
      go(next.state);
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const onInput = () => {
      setReading(true);
      clearTimeout(timer);
      timer = setTimeout(() => void read(box.value), DEBOUNCE_MS);
    };
    const onSubmit = (e: Event) => {
      e.preventDefault();
      clearTimeout(timer);
      void read(box.value);
    };
    // With JS the form has no submit button, so Enter in the box doesn't submit it (the number fields block implicit submission).
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.isComposing) onSubmit(e);
    };
    box.addEventListener("keydown", onKey);
    const onChange = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLInputElement || t instanceof HTMLSelectElement) || !t.name || t.name === "q") return;
      changed.current = t;
      const st = stateNow();
      if (t instanceof HTMLInputElement && t.type === "checkbox") {
        const rest = (st[t.name] ?? []).filter((v) => v !== t.value);
        st[t.name] = t.checked ? [...rest, t.value] : rest;
      } else {
        st[t.name] = t.value === "" || t.value === t.dataset.default ? [] : [t.value];
      }
      go(st, true);
    };
    box.addEventListener("input", onInput);
    form.addEventListener("submit", onSubmit);
    form.addEventListener("change", onChange);
    return () => {
      clearTimeout(timer);
      box.removeEventListener("input", onInput);
      box.removeEventListener("keydown", onKey);
      form.removeEventListener("submit", onSubmit);
      form.removeEventListener("change", onChange);
    };
  }, [prefix, router]);

  // + Plan, + Compare and More like this, on any card (results and rows alike): one listener for the whole page.
  useEffect(() => {
    function addToPlan(code: string, periods: string[], a: HTMLElement) {
      const { store, newer } = loadStore(localStorage);
      if (newer) return setStatus(s.newer);
      const active = store.plans.find((p) => p.id === store.active) ?? null;
      const title = (active && current(active).title) || s.untitled;
      if (active && current(active).items.some((i) => i.code === code)) return setStatus(fill(s.already, { code, plan: title }));
      const term = nextOfferedTerm(periods, new Date());
      const res = addCourse(store, active?.id ?? null, code, term, `+ ${code} · ${termName(term, locale)}`, { id: crypto.randomUUID(), title: s.untitled, label: s.create }, Date.now());
      if (!res) return setStatus(s.tooMany);
      if (!saveStore(localStorage, res.store)) return setStatus(s.saveError);
      a.dataset.done = ""; // T1: "+" turns into a drawn check and the button pulses once
      setStatus(
        <>
          {fill(s.added, { code, plan: title, term: termName(term, locale) })}{" "}
          <a href={`${prefix}/plan`} className="text-link underline">
            {s.openPlan}
          </a>
        </>,
      );
    }
    function addToTray(code: string, a: HTMLElement) {
      const { codes, full } = addCompare(readTray(localStorage.getItem(TRAY_KEY)), code);
      if (full) return setStatus(s.full);
      if (!a.dataset.done) a.dataset.done = "";
      setStatus(null);
      setTray(codes);
      try {
        localStorage.setItem(TRAY_KEY, JSON.stringify(codes));
      } catch {
        setStatus(s.saveError);
      }
    }
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLElement>("a[data-plan], a[data-compare], a[data-like]") : null;
      if (!a) return;
      if (a.dataset.like) {
        // T20: the thumb fills and squashes while the next results load (the old page stays up during the transition).
        a.dataset.on = "";
        a.dataset.pop = "";
        a.addEventListener("animationend", () => delete a.dataset.pop, { once: true });
        // The link itself navigates (next/link); keep the course in the basket for "More like your basket" (REC-07).
        try {
          const next = withBasketCode(localStorage.getItem(BASKET_KEY), a.dataset.like);
          if (next) localStorage.setItem(BASKET_KEY, next);
        } catch {
          // private mode: the URL still holds it
        }
        return;
      }
      e.preventDefault();
      if (a.dataset.compare) addToTray(a.dataset.compare, a);
      else if (a.dataset.plan) addToPlan(a.dataset.plan, (a.dataset.periods ?? "").split(" ").filter(Boolean), a);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [s, locale, prefix]);

  // Done states after each navigation (new cards) and tray change (tray is written to storage before it is set).
  useEffect(markDone, [tray, query]);
  // A thumb that filled on click but whose navigation didn't land as expected (another change won) drains again.
  useEffect(() => {
    for (const a of document.querySelectorAll<HTMLElement>("a[data-like][data-on]")) delete a.dataset.on;
  }, [query]);

  // Above the assistant dock when the page has one.
  const shown = tray.length > 0 || status !== null;
  useEffect(() => {
    if (shown) setLift(document.getElementById("assistant-dock")?.offsetHeight ?? 0); // eslint-disable-line react-hooks/set-state-in-effect -- measured after it renders
  }, [shown]);
  // While the tray is up, the page gets room below its last card, so the tray never hides it (phones especially).
  const trayBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = shown ? (trayBox.current?.offsetHeight ?? 0) + lift : 0;
    document.body.style.paddingBottom = h ? `${h + 16}px` : "";
    return () => {
      document.body.style.paddingBottom = "";
    };
  }, [shown, lift, tray.length, status]);

  function saveTray(codes: string[]) {
    setTray(codes);
    try {
      localStorage.setItem(TRAY_KEY, JSON.stringify(codes));
    } catch {
      // the tray still works for this visit
    }
  }

  return (
    <>
      <p aria-live="polite" className="min-h-5 text-caption text-muted-foreground">
        {pending ? s.busy : note && [note.read.length > 0 && fill(s.read, { words: quote(note.read) }), note.unused.length > 0 && fill(s.unused, { words: quote(note.unused) }), note.plan && s.needsPlan].filter(Boolean).join(" ")}
      </p>
      <div
        role="region"
        aria-label={s.tray}
        style={{ bottom: lift }}
        className="pointer-events-none fixed inset-x-0 z-30 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <div
          ref={trayBox}
          hidden={!shown}
          className="pointer-events-auto mx-auto flex max-w-3xl flex-wrap items-center gap-2 rounded-lg border bg-popover p-3 text-popover-foreground shadow-float transition-[opacity,translate] duration-200 ease-out starting:translate-y-2 starting:opacity-0 motion-reduce:transition-opacity motion-reduce:starting:translate-y-0"
        >
          <p aria-live="polite" className="basis-full text-caption empty:hidden">
            {status}
          </p>
          {tray.length > 0 && (
            <>
              <ul className="flex min-w-0 flex-1 flex-wrap gap-2">
                {tray.map((code) => (
                  <li key={code} className="inline-flex h-11 items-center gap-1 rounded-full border pl-3 tabular-nums sm:pointer-fine:h-9">
                    <span className="label-mono">{code}</span>
                    <button
                      type="button"
                      onClick={() => saveTray(tray.filter((c) => c !== code))}
                      aria-label={fill(s.remove, { code })}
                      className="tactile-sm inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground sm:pointer-fine:size-9"
                    >
                      <span aria-hidden>×</span>
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => saveTray([])} className={`${buttonVariants({ variant: "ghost", size: "sm" })} max-sm:h-11`}>
                {s.clear}
              </button>
              <a href={`${prefix}/compare?c=${tray.join(",")}`} className={`${buttonVariants({ size: "sm" })} max-sm:h-11`}>
                {fill(s.compareN, { n: tray.length })}
              </a>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * "Fits your plan", "In your study line" and "More like your basket": they need this browser's plan and basket, so they
 * are fetched after load (server-rendered by personalRows). A skeleton of the same size holds their place only when
 * there is something to show; with no plan and no basket nothing renders.
 */
export function PersonalRowsIsland({ not }: { not: string[] }) {
  const [rows, setRows] = useState<ReactElement | null | "loading">(null);
  const key = not.join(",");
  useEffect(() => {
    const { store } = loadStore(localStorage);
    const active = store.plans.find((p) => p.id === store.active);
    const plan = active ? current(active) : null;
    const basket = basketCodes(localStorage.getItem(BASKET_KEY));
    if (!plan && basket.length === 0) return;
    setRows("loading"); // eslint-disable-line react-hooks/set-state-in-effect -- storage is readable only after hydration
    let live = true;
    personalRows({ plan, basket, not: key ? key.split(",") : [] }).then(
      (r) => live && setRows(r),
      () => live && setRows(null),
    );
    return () => {
      live = false;
    };
  }, [key]);
  // Their cards render after the page's: mark what is already in the plan or tray.
  useEffect(() => {
    if (rows && rows !== "loading") markDone();
  }, [rows]);
  if (rows === "loading")
    return (
      <div aria-hidden className="flex flex-col gap-3">
        <div className="skeleton h-7 w-48" />
        <div className="skeleton h-4 w-80 max-w-full" />
        <div className="mt-1 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`skeleton min-h-72 rounded-lg ${i > 0 ? "max-md:hidden" : ""} ${i > 1 ? "max-xl:hidden" : ""}`} />
          ))}
        </div>
      </div>
    );
  return rows;
}
