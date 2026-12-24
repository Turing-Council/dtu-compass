"use client";

import { Search } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { EASE, still } from "@/components/plan/card-motion";
import { useCourseSearch } from "@/components/plan/use-course-search";
import type { CourseInfo } from "./actions";
import { type S } from "@/lib/plan-text";
import { BTN } from "./shared";

/** Search-to-add (search_courses `auto`), as a combobox. `unroll`: the box of the button that opened it by a pointer. */
export function AddCourse({ s, label, unroll, onPick, onClose }: { s: S; label: string; unroll: { left: number; w: number } | null; onPick: (c: CourseInfo) => void; onClose: () => void }) {
  const id = useId();
  const { q, setQuery, options, active, setActive, open, pick, onKey, hide } = useCourseSearch(onPick, onClose);
  const input = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => input.current?.focus(), []);
  // The field unrolls from where the Add course button is, at its width, to its own (T18), once, when a pointer opened
  // it. WAAPI: the check re-renders the board after every edit. Reduced motion: it is just there.
  useLayoutEffect(() => {
    const f = field.current?.getBoundingClientRect();
    if (!unroll || !f || still()) return;
    const l = Math.min(Math.max(unroll.left - f.left, 0), f.width);
    const r = Math.max(f.width - l - unroll.w, 0);
    field.current?.animate?.({ clipPath: [`inset(0 ${r}px 0 ${l}px round 4px)`, "inset(0 0 0 0 round 4px)"] }, { duration: 200, easing: EASE });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative flex w-full items-center gap-2">
      <div ref={field} className="relative min-w-0 flex-1">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        enterKeyHint="done"
        value={q}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKey}
        onBlur={hide}
        placeholder={s.addPlaceholder}
        className="h-9 w-full min-w-0 rounded-sm border border-input bg-card pr-2.5 pl-8 text-caption text-card-foreground placeholder:text-muted-foreground focus-visible:border-ring max-md:min-h-11 max-md:text-base pointer-coarse:min-h-11 [&::-webkit-search-cancel-button]:hidden"
      />
      </div>
      <button type="button" className={`${BTN} h-9 pointer-coarse:min-h-11`} onClick={onClose}>
        {s.close}
      </button>
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="edge-fade-y absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-md border bg-popover py-1 text-popover-foreground shadow-float">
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
                onMouseDown={(e) => e.preventDefault()}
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
