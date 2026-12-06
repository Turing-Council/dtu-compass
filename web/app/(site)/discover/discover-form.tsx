"use client";

import { type FormEvent, type KeyboardEvent, type ReactElement, type ReactNode, startTransition, useActionState, useEffect, useId, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { type DiscoverState, importPaste, type Picked, recommend, suggest } from "./actions";

const KEY = "discover"; // localStorage: { basket: Picked[], interests: string } (REC-07)
const MAX = 20;
const COLLAPSE_AT = 6; // longer baskets show the first few and "Show all"
const LONG_WORDS = 180; // about where the API's 256-token cut (REC-08) starts dropping text
const CODE = /^[A-Z0-9]{1,10}$/;
const fill = (s: string, k: string, v: string | number) => s.replace(`{${k}}`, String(v));
const isLong = (text: string) => text.trim().split(/\s+/).length > LONG_WORDS;

type Saved = { basket: Picked[]; interests: string };

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const basket = Array.isArray(raw?.basket)
      ? raw.basket.filter((c: Picked) => typeof c?.code === "string" && CODE.test(c.code)).map((c: Picked) => ({ code: c.code, title: typeof c.title === "string" ? c.title : null }))
      : [];
    return { basket: basket.slice(0, MAX), interests: typeof raw?.interests === "string" ? raw.interests : "" };
  } catch {
    return { basket: [], interests: "" };
  }
}

function save(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private mode or storage full: the page still works, it just won't remember.
  }
}

/**
 * The /discover form (REC-01…08). Its action is the `recommend` server function through useActionState, so
 * without JS it posts and the page comes back with results for the interests and filters (never a GET: free text
 * stays out of URLs). With JS it adds the basket (autocomplete, studieplan paste, remove) as hidden fields, keeps
 * basket and interests in localStorage, and re-ranks on every basket or filter change without a page load.
 * `children` is the page's first render of the results (the intro).
 */
export function DiscoverForm({
  s,
  filtersTitle,
  filters,
  noscript,
  pending: pendingView,
  children,
}: {
  s: Record<string, string>;
  filtersTitle: string;
  filters: ReactNode;
  noscript: string;
  /** Shown in place of the results while a re-rank is in flight (server-rendered: keeps it out of the client bundle). */
  pending: ReactNode;
  children: ReactElement;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [state, dispatch, pending] = useActionState(recommend, { results: children, filters: null, interests: null } as DiscoverState);
  const [basket, setBasket] = useState<Picked[] | null>(null); // null until read from storage
  const [note, setNote] = useState("");
  const [ran, setRan] = useState(false);
  const [long, setLong] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const quiet = useRef(false); // the next submit was started by the page (restore, basket or filter change)
  const scrollAfter = useRef(false);
  const announce = useRef(false); // the student changed the basket: say that the results below changed
  const submitButton = useRef<HTMLButtonElement>(null);
  const resultsBox = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState({ results: true, button: true }); // what is on screen

  // Phones: the results are below the whole form. Offer a way there only while they are off-screen below and the
  // Find courses button is off-screen too, so the link never covers it.
  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      setSeen((v) => {
        const next = { ...v };
        for (const e of entries) {
          if (e.target === resultsBox.current) next.results = e.isIntersecting || e.boundingClientRect.top < 0;
          else next.button = e.isIntersecting;
        }
        return next;
      });
    });
    if (resultsBox.current) io.observe(resultsBox.current);
    if (submitButton.current) io.observe(submitButton.current);
    return () => io.disconnect();
  }, []);

  function submit(byPage: boolean) {
    quiet.current = byPage;
    form.current?.requestSubmit();
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); // React then leaves the action to us: no full-form reset after it, and we can skip empty runs
    const el = e.currentTarget;
    const by = (e.nativeEvent as SubmitEvent).submitter;
    const fd = new FormData(el, by);
    const byPage = quiet.current;
    quiet.current = false;
    if (!fd.getAll("basket").length && !String(fd.get("interests") ?? "").trim()) {
      if (!byPage) setNote(s.needInput);
      return;
    }
    setNote("");
    setRan(true);
    // The results are below the form: after an explicit search or a page change, go there.
    scrollAfter.current = !byPage;
    startTransition(() => dispatch(fd));
  }

  useEffect(() => {
    if (pending) return;
    if (scrollAfter.current) document.getElementById("results")?.scrollIntoView({ block: "start" });
    else if (announce.current) setNote(s.updated);
    scrollAfter.current = announce.current = false;
  }, [pending, s.updated]);

  // Restore the basket and interests; take `?add=CODE` (a course page's "More courses like…") and drop it from the URL.
  useEffect(() => {
    const saved = load();
    const url = new URL(location.href);
    const add = url.searchParams.get("add")?.toUpperCase();
    if (url.searchParams.has("add")) {
      url.searchParams.delete("add");
      history.replaceState(history.state, "", url);
    }
    if (add && CODE.test(add) && saved.basket.length < MAX && !saved.basket.some((c) => c.code === add)) saved.basket.push({ code: add, title: null });
    const box = form.current?.elements.namedItem("interests");
    if (box instanceof HTMLTextAreaElement && !box.value) box.value = saved.interests;
    // localStorage is only readable after hydration.
    setLong(isLong(saved.interests)); // eslint-disable-line react-hooks/set-state-in-effect
    setBasket(saved.basket);
    if (add && saved.basket.some((c) => c.code === add && !c.title)) {
      void suggest(add).then((found) => {
        const hit = found.find((c) => c.code === add);
        if (hit) setBasket((list) => list?.map((c) => (c.code === add ? hit : c)) ?? list);
      }, () => {});
    }
  }, []);

  // Every basket change is saved; every change of its codes re-ranks (a title filled in later doesn't).
  const codes = basket?.map((c) => c.code).join(",") ?? null;
  useEffect(() => {
    if (basket !== null) persist(basket);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basket]);
  useEffect(() => {
    if (codes !== null) submit(true);
  }, [codes]);

  function persist(list: Picked[] | null = basket) {
    const box = form.current?.elements.namedItem("interests");
    save({ basket: list ?? [], interests: box instanceof HTMLTextAreaElement ? box.value : "" });
  }

  function add(items: Picked[]) {
    const list = basket ?? [];
    const fresh = items.filter((c) => !list.some((b) => b.code === c.code));
    const room = MAX - list.length;
    if (fresh.length && room > 0) {
      announce.current = true;
      setBasket([...list, ...fresh.slice(0, room)]);
    }
    return Math.min(fresh.length, room);
  }

  const shown = basket && basket.length > COLLAPSE_AT && !showAll ? basket.slice(0, COLLAPSE_AT - 1) : basket;
  return (
    <form
      ref={form}
      action={dispatch}
      onSubmit={onSubmit}
      onChange={(e) => {
        const t = e.target;
        if (t instanceof HTMLTextAreaElement && t.name === "interests") {
          persist();
          setLong(isLong(t.value));
        } else if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type === "checkbox")) submit(true);
      }}
      className="mt-6 flex flex-col gap-8"
    >
      <div className="grid min-w-0 gap-6 lg:grid-cols-2 lg:items-start lg:gap-x-10">
        <section aria-labelledby="basket-h" className="glass min-w-0 rounded-lg border p-5">
          <h2 id="basket-h" className="label-mono text-muted-foreground">
            {s.basket}
          </h2>
          <p className="mt-1 text-caption font-normal text-muted-foreground">{s.basketHint}</p>
          <noscript>
            <p className="mt-3 rounded-md border border-dashed px-3 py-2 text-caption font-normal">{noscript}</p>
          </noscript>
          {basket !== null && (
            <>
              <AddCourse s={s} full={basket.length >= MAX} onPick={(c) => add([c])} />
              {basket.length >= MAX && <p className="mt-2 text-caption font-normal">{s.full}</p>}
              {basket.length === 0 ? (
                <p className="mt-3 text-caption font-normal text-muted-foreground">{s.empty}</p>
              ) : (
                <ul className="mt-3 flex flex-col">
                  {shown!.map((c) => (
                    <li key={c.code} className="flex min-h-11 items-center gap-3 border-b last:border-b-0">
                      <input type="hidden" name="basket" value={c.code} />
                      <span className="label-mono shrink-0 rounded-md border bg-glass-hover px-1.5 py-0.5">{c.code}</span>
                      <span className="line-clamp-2 min-w-0 flex-1 text-caption font-normal" title={c.title ?? undefined}>
                        {c.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          announce.current = true;
                          setBasket(basket.filter((b) => b.code !== c.code));
                        }}
                        aria-label={fill(s.remove, "code", c.code)}
                        className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-glass-hover hover:text-foreground"
                      >
                        <span aria-hidden className="text-body">×</span>
                      </button>
                    </li>
                  ))}
                  {/* Collapsed courses still count: their codes stay in the form. */}
                  {basket.slice(shown!.length).map((c) => (
                    <input key={c.code} type="hidden" name="basket" value={c.code} />
                  ))}
                </ul>
              )}
              {basket.length > COLLAPSE_AT && (
                <button type="button" onClick={() => setShowAll(!showAll)} aria-expanded={showAll} className="mt-1 inline-flex min-h-11 items-center text-caption text-link underline">
                  {showAll ? s.showFewer : fill(s.showAll, "n", basket.length)}
                </button>
              )}
              <Paste s={s} onImport={add} />
            </>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-6">
          <label className="glass flex flex-col gap-1 rounded-lg border p-5">
            <span className="label-mono text-muted-foreground">{s.interests}</span>
            <span className="text-caption font-normal text-muted-foreground">{s.interestsHint}</span>
            <textarea
              name="interests"
              defaultValue={state.interests ?? undefined}
              maxLength={2000}
              rows={3}
              placeholder={s.interestsPlaceholder}
              aria-describedby={long ? "interests-long" : undefined}
              className="glass mt-1 min-h-24 w-full rounded-md border border-input px-3 py-2 text-body text-card-foreground placeholder:text-muted-foreground focus-visible:border-ring"
            />
            {long && (
              <span id="interests-long" className="text-caption font-normal">
                {s.longText}
              </span>
            )}
          </label>

          <details className="glass min-w-0 rounded-lg border px-4">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between font-medium">
              {filtersTitle}
              <span aria-hidden className="text-muted-foreground">+</span>
            </summary>
            <div id="filters">{state.filters ?? filters}</div>
          </details>

          <div className="flex flex-col gap-2">
            <button
              ref={submitButton}
              type="submit"
              className={buttonVariants({ size: "lg" })}
            >
              {s.submit}
            </button>
            <p aria-live="polite" className="min-h-5 text-caption font-normal">
              {pending ? s.busy : note}
            </p>
          </div>
        </div>
        {/* See the IntersectionObserver above: only while both the results and the Find courses button are off-screen. */}
        {ran && !seen.results && !seen.button && (
          <a href="#results" className={`${buttonVariants({ variant: "secondary", size: "lg" })} sticky bottom-3 z-10 lg:hidden`}>
            {pending ? s.busy : s.toResults} <span aria-hidden className="ml-1.5">↓</span>
          </a>
        )}
      </div>

      <section ref={resultsBox} id="results" aria-labelledby="results-heading" aria-busy={pending} className={`min-w-0 scroll-mt-4 transition-opacity duration-150 ${pending ? "opacity-60" : ""}`}>
        {/* The skeleton only stands in for the first run; later ones keep the old list (focus, scroll position, the section's name). */}
        {pending && ran && state.results === children ? pendingView : state.results}
      </section>
    </form>
  );
}

/**
 * Search-to-add: a combobox over search_courses (`auto`). Enter picks the highlighted course of the list for the
 * text as typed now (never a list left over from shorter text), or a full code typed out; it never submits.
 */
function AddCourse({ s, full, onPick }: { s: Record<string, string>; full: boolean; onPick: (c: Picked) => void }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<Picked[] | null>(null); // null: no list for the current text (yet)
  const [active, setActive] = useState(0);
  const latest = useRef("");

  useEffect(() => {
    const query = q.trim();
    latest.current = query;
    if (!query) return;
    const timer = setTimeout(async () => {
      const found = await suggest(query).catch(() => []);
      if (latest.current === query) {
        setOptions(found);
        setActive(0);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [q]);

  const open = q.trim() !== "" && options !== null;
  function pick(c: Picked) {
    onPick(c);
    setQ("");
    setOptions(null);
  }
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      const code = q.trim().toUpperCase();
      const exact = options?.find((c) => c.code === code);
      if (exact) pick(exact);
      else if (open && options[active]) pick(options[active]);
      else if (CODE.test(code) && /\d/.test(code) && code.length >= 5) pick({ code, title: null });
    } else if (e.key === "ArrowDown" && open) {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === "ArrowUp" && open) {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Escape" && open) {
      e.preventDefault(); // first Escape closes the list; the next one clears the field (native search input)
      setOptions(null);
    }
  }

  return (
    <div className="relative mt-3">
      <label htmlFor={`${id}-q`} className="sr-only">
        {s.addLabel}
      </label>
      <input
        id={`${id}-q`}
        type="search"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        enterKeyHint="done"
        disabled={full}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOptions(null); // the old list belongs to the old text
        }}
        onKeyDown={onKey}
        onBlur={() => setOptions(null)}
        placeholder={s.addPlaceholder}
        className="glass h-11 w-full min-w-0 rounded-full border border-input px-4 text-body text-card-foreground placeholder:text-muted-foreground focus-visible:border-ring disabled:opacity-60 [&::-webkit-search-cancel-button]:hidden"
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={s.addLabel} className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-lg border bg-popover py-1 text-popover-foreground">
          {options.length === 0 ? (
            <li role="option" aria-selected={false} aria-disabled className="px-3 py-2 text-caption font-normal text-muted-foreground">
              {s.noMatch}
            </li>
          ) : (
            options.map((c, i) => (
              <li
                key={c.code}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()} // keep focus in the input
                onClick={() => pick(c)}
                onMouseMove={() => setActive(i)}
                className="flex min-h-11 cursor-pointer items-baseline gap-3 px-3 py-2 aria-selected:bg-accent"
              >
                <span className="label-mono shrink-0">{c.code}</span>
                <span className="min-w-0 text-caption font-normal [overflow-wrap:anywhere]">{c.title}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/** REC-06: paste a course list from studieplan.dtu.dk; parse_study_planner_text finds the codes. */
function Paste({ s, onImport }: { s: Record<string, string>; onImport: (items: Picked[]) => number }) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try {
      const { found, unknown, limited } = await importPaste(box.current?.value ?? "");
      const n = onImport(found);
      const missing = unknown.length ? ` ${fill(s.notFound, "codes", unknown.join(", "))}` : "";
      setMsg(limited ? s.limited : (n ? fill(s.pasted, "n", n) : s.pastedNone) + missing);
      if (n && box.current) box.current.value = "";
    } catch {
      setMsg(s.failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="mt-3 rounded-lg border px-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-caption">{s.paste}</summary>
      <label htmlFor={`${id}-paste`} className="block text-caption font-normal text-muted-foreground">
        {s.pasteHint}
      </label>
      <textarea
        id={`${id}-paste`}
        ref={box}
        rows={4}
        maxLength={20000}
        aria-label={s.pasteLabel}
        className="glass mt-2 w-full rounded-md border border-input px-3 py-2 text-caption text-card-foreground focus-visible:border-ring"
      />
      <div className="mb-3 mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={go}
          disabled={busy}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          {s.pasteButton}
        </button>
        <span aria-live="polite" className="text-caption font-normal">
          {msg}
        </span>
      </div>
    </details>
  );
}
