"use client";

import { SearchIcon, XIcon } from "lucide-react";
import { type FormEvent, useEffect, useRef } from "react";
import { applyIntent, holds, type Pair } from "@/lib/explore";
import { NUMBERS } from "@/lib/search-params";
import { interpret } from "./actions";
import { useLive } from "./live";

// What is on the page as something else than a form field: sent along by the plain form, before or without scripts.
const KEPT = ["teacher", "tname", "sort", "order", "like", "not", "slot", "xslot", "xday", ...Object.keys(NUMBERS)];

/**
 * The search field. Enter or the button reads the sentence (parse_search_intent): what is a filter becomes one, the topic
 * is searched, and the student's own words stay in the field for as long as they say what is searched. The next words
 * take away what the last ones set.
 */
export function SearchField({ label, placeholder, placeholderShort, clear }: { label: string; placeholder: string; placeholderShort: string; clear: string }) {
  const { state, view, changeAfter, parts, s } = useLive();
  const input = useRef<HTMLInputElement>(null);
  const q = view.q?.[0] ?? "";
  // The sentence in the field and what was read from it. Back, Clear filters or a cross on a chip can end it: then the
  // field has the words that still count, and the filters that are left belong to the student.
  const read = useRef<{ text: string; q: string; said: Pair[]; fromText: Pair[] }>({ text: q, q, said: [], fromText: [] });
  useEffect(() => {
    const last = read.current;
    const sameWords = q === last.q;
    if (sameWords && holds(view, last.said)) return;
    const el = input.current;
    if (el && (!sameWords || el.value.trim() === last.text)) el.value = q; // new words, not sent yet, stay
    read.current = { text: q, q, said: [], fromText: [] };
  }, [view, q]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = input.current?.value.trim() ?? "";
    changeAfter(async () => {
      // Unread (over the limit, or no answer), the words are searched as they are.
      const intent = (text && (await interpret(text).catch(() => null))) || { query: text || null, chips: [] };
      return (now) => {
        const { state: next, said, fromText } = applyIntent(now, read.current.fromText, intent);
        read.current = { text, q: next.q?.[0] ?? "", said, fromText };
        return next;
      };
    });
  };

  return (
    <form
      id="search-form"
      action={`${parts.base}/search`}
      method="get"
      role="search"
      onSubmit={submit}
      className="flex h-(--control-lg) items-center gap-3 rounded-md border border-input bg-field pr-1 pl-4 focus-within:border-primary focus-within:ring-3 focus-within:ring-ring-halo max-lg:h-12.5"
    >
      <SearchIcon aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-muted-foreground" />
      <span className="relative flex h-full min-w-0 flex-1 items-center gap-1 lg:gap-3">
        <input
          ref={input}
          id="search-words"
          type="search"
          name="q"
          defaultValue={q}
          aria-label={label}
          placeholder=" "
          autoComplete="off"
          enterKeyHint="search"
          maxLength={500}
          className="peer h-full min-w-0 flex-1 bg-transparent text-control-lg focus-visible:outline-transparent [&::-webkit-search-cancel-button]:hidden"
        />
        {/* Two lengths of one placeholder; the field's name says the same. */}
        <span aria-hidden className="pointer-events-none absolute left-0 hidden max-w-full truncate text-control-lg text-muted-foreground peer-placeholder-shown:block">
          <span className="max-lg:hidden">{placeholder}</span>
          <span className="lg:hidden">{placeholderShort}</span>
        </span>
        <button
          type="button"
          aria-label={clear}
          onClick={() => {
            if (input.current) input.current.value = "";
            input.current?.focus();
          }}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-md peer-placeholder-shown:hidden hover:bg-muted lg:size-9"
        >
          <XIcon aria-hidden strokeWidth={1.75} className="size-5" />
        </button>
      </span>
      <button type="submit" className="tactile h-10 shrink-0 rounded-md bg-primary px-4 text-button text-primary-foreground hover:bg-primary-hover max-lg:sr-only max-lg:focus:not-sr-only max-lg:focus:h-10 max-lg:focus:px-4">
        {s.search}
      </button>
      {KEPT.flatMap((key) => (state[key] ?? []).map((v) => <input key={`${key}-${v}`} type="hidden" name={key} value={v} />))}
    </form>
  );
}
