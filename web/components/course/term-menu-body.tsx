"use client";

import { Popover } from "@base-ui/react/popover";
import { Check } from "lucide-react";
import { type MouseEvent, type RefObject, useRef } from "react";
import { useMedia, WIDE } from "@/components/motion/use-media";
import { Window } from "@/components/ui/dialog";
import { FLOAT, ROW, rowLook } from "@/components/ui/menu";
import { moveFocus } from "@/lib/arrow-keys";
import type { MenuLink } from "./term-menu";

/** The list of a `TermMenu`: floating at its button, below 1024 px a sheet. Arrow keys move, Enter chooses, Esc closes. */
export default function TermMenuBody({ open, onOpenChange, button, title, links, closeLabel, align, onChoose }: { open: boolean; onOpenChange: (open: boolean) => void; button: RefObject<HTMLButtonElement | null>; title: string; links: MenuLink[]; closeLabel: string; align: "start" | "end"; onChoose: (href: string) => void }) {
  const wide = useMedia(WIDE);
  const list = useRef<HTMLDivElement>(null);
  const first = () => list.current?.querySelector<HTMLElement>("[aria-checked=true]") ?? list.current?.querySelector<HTMLElement>("[role^=menuitem]") ?? true;
  const press = (e: MouseEvent, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window: the browser's business
    e.preventDefault();
    onChoose(href);
  };
  const rows = (
    <div ref={list} role="menu" aria-label={title} onKeyDown={(e) => moveFocus(e, "[role^=menuitem]")}>
      {links.map((l) => (
        <a key={l.href} href={l.href} role="menuitemradio" aria-checked={l.current} tabIndex={-1} onClick={(e) => press(e, l.href)} className={`${ROW} ${rowLook({ selected: l.current })} tabular-nums max-lg:min-h-12`}>
          <span className="min-w-0 flex-1">{l.label}</span>
          {l.end && <span className="shrink-0 text-small font-normal text-muted-foreground">{l.end}</span>}
          {l.current && <Check aria-hidden strokeWidth={1.75} className="size-4 shrink-0 text-link" />}
        </a>
      ))}
    </div>
  );
  if (!wide)
    return (
      <Window kind="sheet" open={open} onOpenChange={onOpenChange} title={title} closeLabel={closeLabel} initialFocus={first} finalFocus={button} contentClassName="gap-0 px-2 lg:px-2">
        {rows}
      </Window>
    );
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Portal>
        <Popover.Positioner anchor={button} align={align} sideOffset={6} collisionPadding={8} className="z-50 outline-none">
          <Popover.Popup aria-label={title} initialFocus={first} finalFocus={button} className={`${FLOAT} max-h-[min(var(--available-height),30rem)] w-74 max-w-[calc(100vw-1rem)] p-2`}>
            <p aria-hidden className="px-2.5 py-1.5 text-small font-semibold text-muted-foreground">
              {title}
            </p>
            {rows}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
