"use client";

import { Dialog } from "@base-ui/react/dialog";
import { SearchIcon } from "lucide-react";
import type { Dict } from "@/lib/i18n";

export type PaletteStrings = Dict["header"]["palette"];

/**
 * The ⌘K search palette: a centred glass modal on a 70% navy scrim (DESIGN.md). Base UI's Dialog traps focus,
 * closes on Esc and returns focus to where it was. The field is a plain GET form, so Enter goes to
 * `/search?q=…` with no router code.
 */
export default function CommandPalette({
  open,
  onOpenChange,
  action,
  s,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  action: string;
  s: PaletteStrings;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-background/70 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed top-[16vh] left-1/2 z-50 w-[min(38rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-lg border border-border-strong bg-popover/90 text-popover-foreground shadow-[0_24px_64px_-16px_var(--focus-shadow)] backdrop-blur-xl transition-[opacity,transform] duration-150 ease-out data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0">
          <Dialog.Title className="sr-only">{s.title}</Dialog.Title>
          <form action={action} method="get" role="search">
            <label className="flex items-center gap-3 px-4">
              <span className="sr-only">{s.title}</span>
              <SearchIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <input
                type="search"
                name="q"
                placeholder={s.placeholder}
                autoComplete="off"
                enterKeyHint="search"
                className="h-14 min-w-0 flex-1 bg-transparent text-body text-popover-foreground placeholder:text-muted-foreground focus-visible:outline-offset-[-2px] focus-visible:shadow-none [&::-webkit-search-cancel-button]:hidden"
              />
            </label>
            <p className="label-mono flex flex-wrap gap-x-5 gap-y-1 border-t px-4 py-3 text-muted-foreground">
              <span>
                <kbd className="rounded-full border px-2 py-0.5">Enter</kbd> {s.toSearch}
              </span>
              <span>
                <kbd className="rounded-full border px-2 py-0.5">Esc</kbd> {s.toClose}
              </span>
            </p>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
