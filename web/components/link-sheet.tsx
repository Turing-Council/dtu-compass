"use client";

import Link from "next/link";
import { type RefObject, useRef } from "react";
import type { SheetLink } from "@/components/link-field";
import { Window } from "@/components/ui/dialog";
import { ROW, rowLook, RowWords } from "@/components/ui/menu";

/** The sheet of a `LinkField`. A link to a part of this page (`#…`) puts the focus on that part's heading. */
export default function LinkSheet({
  open,
  onOpenChange,
  title,
  links,
  current,
  closeLabel,
  field,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  links: readonly SheetLink[];
  current: "location" | "true";
  closeLabel: string;
  field: RefObject<HTMLButtonElement | null>;
}) {
  const list = useRef<HTMLElement>(null);
  const goTo = useRef<string | null>(null);
  return (
    <Window
      kind="sheet"
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      closeLabel={closeLabel}
      initialFocus={() => list.current?.querySelector<HTMLElement>("[aria-current]") ?? list.current?.querySelector("a")}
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
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            scroll={false}
            aria-current={l.current ? current : undefined}
            onClick={(e) => {
              onOpenChange(false);
              if (!l.href.startsWith("#")) return;
              // The page can't scroll while the sheet is open: close it first, then go there.
              e.preventDefault();
              goTo.current = l.href.slice(1);
              setTimeout(() => (location.hash = l.href), 50);
            }}
            className={`${ROW} ${rowLook({ selected: l.current })} min-h-12`}
          >
            <RowWords label={l.label} selected={l.current} />
          </Link>
        ))}
      </nav>
    </Window>
  );
}
