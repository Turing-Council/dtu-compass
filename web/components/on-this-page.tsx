"use client";

import { useEffect, useRef, useState } from "react";
import { Window } from "@/components/ui/dialog";
import { ROW, rowLook, RowWords } from "@/components/ui/menu";
import { SELECT_BOX, SelectArrow } from "@/components/ui/select-field";
import { currentPart } from "@/lib/on-this-page";

export type Part = { id: string; title: string };

/** The part that is being read: the last heading above the upper third of the window. */
function useCurrent(parts: readonly Part[]) {
  const [current, setCurrent] = useState(parts[0]?.id);
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      const tops = parts.map((p) => document.getElementById(p.id)?.getBoundingClientRect().top ?? Infinity);
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      setCurrent(parts[currentPart(tops, innerHeight / 3, atEnd)]?.id);
    };
    const later = () => (frame ||= requestAnimationFrame(look));
    later();
    addEventListener("scroll", later, { passive: true });
    addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", later);
      removeEventListener("resize", later);
    };
  }, [parts]);
  return current;
}

/**
 * The parts of a long text as real links. On a computer the list stands beside the text, stays in view and marks the part you
 * read (`aria-current`). Below 1024 px it is a field that opens the same links in a sheet.
 */
export function OnThisPage({ parts, title, closeLabel }: { parts: readonly Part[]; title: string; closeLabel: string }) {
  const current = useCurrent(parts);
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);
  const goTo = useRef<string | null>(null);
  return (
    <div className="lg:w-55 lg:shrink-0 print:hidden">
      <nav aria-label={title} className="sticky top-[calc(var(--header-height)+1.5rem)] flex max-h-[calc(100dvh-var(--header-height)-3rem)] flex-col gap-1 overflow-y-auto max-lg:hidden">
        <p aria-hidden className="text-small font-semibold text-muted-foreground">
          {title}
        </p>
        <ul className="flex flex-col gap-1">
          {parts.map((p) => (
            <li key={p.id}>
              <a
                href={`#${p.id}`}
                aria-current={p.id === current ? "location" : undefined}
                className="flex min-h-8 items-center border-l-2 px-3 py-1.5 text-detail text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:-outline-offset-2 aria-[current]:border-primary aria-[current]:font-semibold aria-[current]:text-link"
              >
                {p.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="max-w-reading lg:hidden">
        <button ref={field} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className={SELECT_BOX}>
          {title}
          <SelectArrow />
        </button>
        <Window
          kind="sheet"
          open={open}
          onOpenChange={setOpen}
          title={title}
          closeLabel={closeLabel}
          initialFocus={() => list.current?.querySelector<HTMLElement>("[aria-current]") ?? list.current?.querySelector("a")}
          // After a choice the focus goes to that part's heading, else back to the field.
          finalFocus={() => {
            const heading = goTo.current && document.getElementById(`${goTo.current}-h`);
            goTo.current = null;
            if (!heading) return field.current;
            heading.tabIndex = -1;
            heading.style.outline = "none";
            return heading;
          }}
          contentClassName="gap-0 px-2 lg:px-2"
        >
          <nav ref={list} aria-label={title}>
            {parts.map((p) => (
              <a
                key={p.id}
                href={`#${p.id}`}
                aria-current={p.id === current ? "location" : undefined}
                onClick={(e) => {
                  // The page can't scroll while the sheet is open: close it first, then go there.
                  e.preventDefault();
                  goTo.current = p.id;
                  setOpen(false);
                  setTimeout(() => (location.hash = p.id), 50);
                }}
                className={`${ROW} ${rowLook({ selected: p.id === current })} min-h-12`}
              >
                <RowWords label={p.title} selected={p.id === current} />
              </a>
            ))}
          </nav>
        </Window>
      </div>
    </div>
  );
}
