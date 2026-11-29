"use client";

import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { importPaste, type Picked, recommend, suggest } from "./actions";

const KEY = "discover"; // localStorage: { basket: Picked[], interests: string } (REC-07)
const MAX = 20;
const CODE = /^[A-Z0-9]{1,10}$/;
const fill = (s: string, k: string, v: string | number) => s.replace(`{${k}}`, String(v));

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
 * The /discover form (REC-01…08). Without JS it is a plain GET form (interests and filters; the page renders the
 * results). With JS it adds the basket (autocomplete, studieplan paste, remove), keeps basket and interests in
 * localStorage, and asks the `recommend` server function for results instead of navigating; the results come
 * back as server-rendered markup. `children` is the page's own first render of the results.
 */
export function DiscoverForm({
  action,
  s,
  interests,
  filtersTitle,
  filters,
  noscript,
  hasResults,
  children,
}: {
  action: string;
  s: Record<string, string>;
  interests: string;
  filtersTitle: string;
  filters: ReactNode;
  noscript: string;
  hasResults: boolean;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [basket, setBasket] = useState<Picked[] | null>(null); // null until read from storage
  const [results, setResults] = useState<ReactNode>(children);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const seq = useRef(0);
  const first = useRef(true);

  async function run(codes: string[], cursor?: string, quiet = false) {
    const el = form.current;
    if (!el) return;
    const entries = [...new FormData(el)].filter((e): e is [string, string] => typeof e[1] === "string" && e[1].trim() !== "");
    if (cursor) entries.push(["cursor", cursor]);
    if (codes.length === 0 && !entries.some(([k]) => k === "interests")) {
      if (!quiet) setNote(s.needInput);
      return;
    }
    const id = ++seq.current;
    setBusy(true);
    setNote("");
    try {
      const node = await recommend(codes, entries);
      if (id === seq.current) setResults(node);
    } catch {
      if (id === seq.current) setNote(s.failed);
    } finally {
      if (id === seq.current) setBusy(false);
    }
  }

  // Restore the basket and interests (and add `?add=CODE` from a course page's "Find more like this").
  useEffect(() => {
    const saved = load();
    const add = new URLSearchParams(location.search).get("add")?.toUpperCase();
    if (add && CODE.test(add) && saved.basket.length < MAX && !saved.basket.some((c) => c.code === add)) saved.basket.push({ code: add, title: null });
    const box = form.current?.elements.namedItem("interests");
    if (box instanceof HTMLTextAreaElement && !box.value) box.value = saved.interests;
    setBasket(saved.basket); // eslint-disable-line react-hooks/set-state-in-effect -- localStorage is only readable after hydration
    // A code from `?add=` has no title yet: look it up (a title change doesn't re-rank, see `codes` below).
    if (add && saved.basket.some((c) => c.code === add && !c.title)) {
      void suggest(add).then((found) => {
        const hit = found.find((c) => c.code === add);
        if (hit) setBasket((list) => list?.map((c) => (c.code === add ? hit : c)) ?? list);
      }, () => {});
    }
  }, []);

  // Every basket change is saved; every change of its codes re-ranks. The first run after loading keeps the page's
  // own results when the basket is empty (a shared ?interests= link), and stays quiet when there is nothing to rank yet.
  const codes = basket?.map((c) => c.code).join(",") ?? null;
  useEffect(() => {
    if (basket !== null) persist(basket);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basket]);
  useEffect(() => {
    if (codes === null) return;
    const list = codes ? codes.split(",") : [];
    const quiet = first.current;
    first.current = false;
    if (quiet && list.length === 0 && hasResults) return;
    void run(list, undefined, quiet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codes]);

  function persist(list: Picked[] | null = basket) {
    const box = form.current?.elements.namedItem("interests");
    save({ basket: list ?? [], interests: box instanceof HTMLTextAreaElement ? box.value : "" });
  }

  function add(items: Picked[]) {
    const list = basket ?? [];
    const fresh = items.filter((c) => !list.some((b) => b.code === c.code));
    const room = MAX - list.length;
    if (fresh.length > room) setNote(s.full);
    if (fresh.length && room > 0) setBasket([...list, ...fresh.slice(0, room)]);
    return Math.min(fresh.length, room);
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const by = (e.nativeEvent as SubmitEvent).submitter;
    const cursor = by instanceof HTMLButtonElement && by.name === "cursor" ? by.value : undefined;
    void run((basket ?? []).map((c) => c.code), cursor);
    if (cursor !== undefined) document.getElementById("results")?.scrollIntoView({ block: "start" });
  }

  return (
    <form
      ref={form}
      action={action}
      method="get"
      onSubmit={onSubmit}
      onChange={(e) => {
        const t = e.target;
        if (t instanceof HTMLTextAreaElement) persist();
        else if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type === "checkbox")) void run((basket ?? []).map((c) => c.code), undefined, true);
      }}
      className="mt-6 flex flex-col gap-8 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)] lg:gap-10"
    >
      <div className="flex min-w-0 flex-col gap-6">
        <section aria-labelledby="basket-h">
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
              {basket.length === 0 ? (
                <p className="mt-3 text-caption font-normal text-muted-foreground">{s.empty}</p>
              ) : (
                <ul className="mt-3 flex flex-col">
                  {basket.map((c) => (
                    <li key={c.code} className="flex min-h-11 items-center gap-3 border-b last:border-b-0">
                      <span className="label-mono shrink-0">{c.code}</span>
                      <span className="min-w-0 flex-1 truncate text-caption font-normal" title={c.title ?? undefined}>
                        {c.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => setBasket(basket.filter((b) => b.code !== c.code))}
                        aria-label={fill(s.remove, "code", c.code)}
                        className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        <span aria-hidden className="text-body">×</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <Paste s={s} onImport={add} />
            </>
          )}
        </section>

        <label className="flex flex-col gap-1">
          <span className="font-medium">{s.interests}</span>
          <span className="text-caption font-normal text-muted-foreground">{s.interestsHint}</span>
          <textarea
            name="interests"
            defaultValue={interests}
            maxLength={2000}
            rows={3}
            placeholder={s.interestsPlaceholder}
            className="mt-1 min-h-24 w-full rounded-md border border-input bg-card px-3 py-2 text-body text-card-foreground placeholder:text-muted-foreground focus-visible:border-ring"
          />
        </label>

        <details className="min-w-0 rounded-lg border px-4">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between font-medium">
            {filtersTitle}
            <span aria-hidden className="text-muted-foreground">+</span>
          </summary>
          <div id="filters">{filters}</div>
        </details>

        <div className="flex flex-col gap-2">
          <button
            type="submit"
            className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 text-body font-medium text-primary-foreground transition-transform duration-150 ease-out hover:bg-primary/90 active:scale-[0.97]"
          >
            {s.submit}
          </button>
          <p aria-live="polite" className="min-h-5 text-caption font-normal">
            {busy ? s.busy : note}
          </p>
        </div>
      </div>

      <section id="results" aria-labelledby="results-heading" aria-busy={busy} className={`min-w-0 scroll-mt-4 transition-opacity duration-150 ${busy ? "opacity-60" : ""}`}>
        {results}
      </section>
    </form>
  );
}

/** Search-to-add: a combobox over search_courses (`auto`). Enter picks the highlighted course and never submits the form. */
function AddCourse({ s, full, onPick }: { s: Record<string, string>; full: boolean; onPick: (c: Picked) => void }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<Picked[] | null>(null); // null: nothing asked yet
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
      if (open && options[active]) pick(options[active]);
      else if (CODE.test(code) && /\d/.test(code)) pick({ code, title: null });
    } else if (e.key === "ArrowDown" && open) {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === "ArrowUp" && open) {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Escape") {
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
          if (!e.target.value.trim()) setOptions(null);
        }}
        onKeyDown={onKey}
        onBlur={() => setOptions(null)}
        placeholder={full ? s.full : s.addPlaceholder}
        className="h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-body text-card-foreground placeholder:text-muted-foreground focus-visible:border-ring disabled:opacity-60 [&::-webkit-search-cancel-button]:hidden"
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={s.addLabel} className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-md border bg-popover py-1 text-popover-foreground">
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
      const found = await importPaste(box.current?.value ?? "");
      const n = onImport(found);
      setMsg(n ? fill(s.pasted, "n", n) : s.pastedNone);
      if (n && box.current) box.current.value = "";
    } catch {
      setMsg(s.failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="mt-3 rounded-md border px-3">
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
        className="mt-2 w-full rounded-md border border-input bg-card px-3 py-2 text-caption text-card-foreground focus-visible:border-ring"
      />
      <div className="mb-3 mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={go}
          disabled={busy}
          className="inline-flex h-9 items-center rounded-md border border-input px-3 text-caption font-medium transition-transform duration-150 ease-out hover:bg-accent active:scale-[0.97] disabled:opacity-60"
        >
          {s.pasteButton}
        </button>
        <span aria-live="polite" className="text-caption font-normal text-muted-foreground">
          {msg}
        </span>
      </div>
    </details>
  );
}
