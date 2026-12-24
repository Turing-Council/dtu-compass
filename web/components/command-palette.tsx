"use client";

import { Dialog } from "@base-ui/react/dialog";
import { SearchIcon } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import type { Dict } from "@/lib/i18n";

export type PaletteStrings = Dict["header"]["palette"];
/** Where a pointer opened it (the pill's centre, viewport px); null when opened from the keyboard. */
export type PaletteOrigin = { x: number; y: number } | null;

/**
 * The ⌘K search palette: a centred solid modal on a scrim that dims the page (DESIGN.md: no translucent
 * layer over another). Base UI's Dialog traps focus, closes on Esc and returns focus to where it was. The field is a
 * plain GET form, so Enter goes to `/search?q=…` with no router code.
 * Motion: opened with the pointer it grows out of the pill (`origin`), the pill's round ends straightening into the
 * panel, 150 ms. From the keyboard, and on every close, nothing animates (DESIGN.md: frequent, keyboard).
 */
export default function CommandPalette({
  open,
  onOpenChange,
  origin,
  action,
  s,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  origin: PaletteOrigin;
  action: string;
  s: PaletteStrings;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`fixed inset-0 z-50 bg-scrim ${origin ? "transition-opacity duration-150 data-starting-style:opacity-0" : ""}`} />
        <Dialog.Popup
          // The pill's centre in the popup's own box: it is centred (left 50%, translated back by half its width), 16vh down.
          style={origin ? { transformOrigin: `calc(${origin.x}px - 50vw + min(38rem, 100vw - 2rem) / 2) calc(${origin.y}px - 16vh)` } : undefined}
          className={`fixed top-[16vh] left-1/2 z-50 w-[min(38rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-lg border border-border-float bg-popover text-popover-foreground shadow-float ${origin ? "transition-[opacity,scale,border-radius] duration-150 data-starting-style:scale-[0.4] data-starting-style:rounded-md data-starting-style:opacity-0" : ""}`}
        >
          <Dialog.Title className="sr-only">{s.title}</Dialog.Title>
          <form action={action} method="get" role="search">
            <label className="flex items-center gap-3 rounded-t-lg px-4 -outline-offset-2 outline-ring has-focus-visible:outline-2">
              <span className="sr-only">{s.title}</span>
              <SearchIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <input
                type="search"
                name="q"
                placeholder={s.placeholder}
                autoComplete="off"
                enterKeyHint="search"
                className="h-14 min-w-0 flex-1 bg-transparent text-body text-popover-foreground placeholder:text-muted-foreground focus-visible:shadow-none focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
            </label>
            <p className="label-mono flex flex-wrap gap-x-5 gap-y-1 border-t px-4 py-3 text-muted-foreground max-lg:hidden">
              <span>
                <Kbd>Enter</Kbd> {s.toSearch}
              </span>
              <span>
                <Kbd>Esc</Kbd> {s.toClose}
              </span>
            </p>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
