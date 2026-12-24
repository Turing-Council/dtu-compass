"use client";

import { type RefObject, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { LoaderCircleIcon, SearchIcon, XIcon } from "lucide-react";
import { useMedia, WIDE } from "@/components/motion/use-media";
import { Kbd } from "@/components/ui/kbd";
import { useBackCloses } from "@/components/ui/use-back-closes";
import { type Pick, type SearchStrings, useSearchPanel } from "./search-panel";

export type { SearchStrings };
/** Where a pointer opened it (the field's centre, viewport px); null when opened from the keyboard. */
export type PaletteOrigin = { x: number; y: number } | null;

/**
 * The search window (⌘K, UX-06): a field and the search panel (search-panel.tsx) over the dimmed page; the whole screen
 * below 1024 px. Base UI's Dialog traps focus, closes on Esc and returns focus to where it was. The field is a plain GET
 * form, so Enter goes to `/search?q=…` with no router code.
 * With `pick` it is "Add a course": a press gives the code back and closes the window; no page opens.
 * Motion: opened with the pointer it grows out of the field in the header (`origin`), 150 ms. From the keyboard, below
 * 1024 px, and on every close, nothing animates (DESIGN.md: frequent, keyboard).
 */
export default function CommandPalette({
  open,
  onOpenChange,
  origin,
  prefix,
  s,
  pick,
  start,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  origin: PaletteOrigin;
  prefix: string;
  s: SearchStrings;
  pick?: Pick;
  /** Words that are in the field when it opens. */
  start?: string;
}) {
  const adding = pick && {
    has: pick.has,
    onPick: (code: string) => {
      pick.onPick(code);
      onOpenChange(false);
    },
  };
  const input = useRef<HTMLInputElement>(null);
  useBackCloses(open, () => onOpenChange(false));
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className={`fixed inset-0 z-50 bg-scrim ${origin ? "lg:transition-opacity lg:duration-150 lg:data-starting-style:opacity-0" : ""}`} />
        <Dialog.Popup
          initialFocus={input}
          // The field's centre in the window's own box: it is centred (left 50%, translated back by half its width), 6rem down.
          style={origin ? { transformOrigin: `calc(${origin.x}px - 50vw + 20rem) calc(${origin.y}px - 6rem)` } : undefined}
          className={`fixed z-50 flex flex-col overflow-hidden ${pick ? "bg-card" : "bg-background"} text-foreground outline-none max-lg:inset-0 lg:top-24 lg:left-1/2 lg:max-h-[calc(100dvh-8rem)] lg:w-160 lg:-translate-x-1/2 lg:rounded-2xl lg:border lg:border-border-float lg:bg-card lg:shadow-high ${origin ? "lg:transition-[opacity,scale] lg:duration-150 lg:data-starting-style:scale-[0.4] lg:data-starting-style:opacity-0" : ""}`}
        >
          {pick ? (
            <div className="flex shrink-0 items-center justify-between pt-[max(0.5rem,env(safe-area-inset-top))] pr-1.5 pl-4 lg:pt-4 lg:pr-3.5 lg:pl-6">
              <Dialog.Title className="text-card-title">{s.add.title}</Dialog.Title>
              <Dialog.Close aria-label={s.add.close} className="tactile-sm inline-flex size-11 items-center justify-center rounded-md hover:bg-muted">
                <XIcon aria-hidden strokeWidth={1.75} className="size-5" />
              </Dialog.Close>
            </div>
          ) : (
            <Dialog.Title className="sr-only">{s.title}</Dialog.Title>
          )}
          <Search prefix={prefix} s={s} pick={adding} start={start} input={input} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Mounted with the window, so every opening starts with an empty field, or with `start`. */
function Search({ prefix, s, pick, start = "", input }: { prefix: string; s: SearchStrings; pick?: Pick; start?: string; input: RefObject<HTMLInputElement | null> }) {
  const [text, setText] = useState(start);
  const wide = useMedia(WIDE);
  const { field, submit, going, panel } = useSearchPanel({ id: "search-window", text, setText, s, prefix, pick });
  return (
    <>
      <form action={`${prefix}/search`} method="get" role="search" onSubmit={submit} className={`flex shrink-0 items-center gap-2 bg-card ${pick ? "px-4 pt-2 pb-3 lg:pt-3" : "pt-[max(0.625rem,env(safe-area-inset-top))] pr-2 pb-3 pl-4 max-lg:border-b lg:p-4"}`}>
        <div className="flex h-(--control-lg) min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-primary bg-field pr-1.5 pl-4 ring-3 ring-ring-halo lg:h-16">
          {going ? <LoaderCircleIcon aria-hidden strokeWidth={1.75} className="size-5 shrink-0 animate-spin text-link motion-reduce:animate-none" /> : <SearchIcon aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-muted-foreground" />}
          {/* The box around it shows the focus (border and halo). */}
          <input
            {...field}
            ref={input}
            type="search"
            name="q"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label={pick ? s.add.field : s.title}
            placeholder={pick ? s.add.field : wide ? s.placeholder : s.placeholderShort}
            autoComplete="off"
            enterKeyHint="search"
            maxLength={500}
            className="h-full min-w-0 flex-1 bg-transparent text-control-lg placeholder:text-muted-foreground focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {text && (
            <button
              type="button"
              aria-label={s.clearField}
              onClick={() => {
                setText("");
                input.current?.focus();
              }}
              className="tactile-sm hit-pad inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon aria-hidden strokeWidth={1.75} className="size-5" />
            </button>
          )}
        </div>
        {!pick && <Dialog.Close className="tactile inline-flex h-11 shrink-0 items-center rounded-md px-2 text-button text-link lg:hidden">{s.cancel}</Dialog.Close>}
      </form>
      <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)] ${pick ? "" : "lg:border-t"}`}>{panel}</div>
      <p className="hidden shrink-0 gap-5 border-t bg-background px-5 py-2.5 text-small text-muted-foreground lg:flex">
        {!pick && <Key keys={["↑", "↓"]} does={s.toMove} />}
        <Key keys={["Enter"]} does={pick ? s.add.toAdd : s.toOpen} />
        <Key keys={["Esc"]} does={pick ? s.add.toClose : s.toClose} />
      </p>
    </>
  );
}

function Key({ keys, does }: { keys: string[]; does: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((k) => (
        <Kbd key={k}>{k}</Kbd>
      ))}
      {does}
    </span>
  );
}
