"use client";

import { Popover } from "@base-ui/react/popover";
import { SearchIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useMedia, WIDE } from "@/components/motion/use-media";
import { type Pick, type SearchStrings, useSearchPanel } from "@/components/search-panel";
import { Window } from "@/components/ui/dialog";

/** What was pressed to add a course: the panel opens under it (`over`: on top of it, for the field itself). */
export type AddAt = { element: HTMLElement; over?: boolean; text?: string };

type Props = { at: AddAt | null; onClose: () => void; pick: Pick; s: SearchStrings; prefix: string; closeLabel: string };

/**
 * "Add a course": a field and the search panel in its "add" mode. From 1024 px it floats at what was pressed; below
 * that it is a sheet from the bottom. A pick closes it. The focus goes back to what opened it; after a pick in the sheet
 * it is left for the new course, which the page gives it to (the button may be gone or hidden by then).
 */
export function AddCourse({ at, onClose, pick, s, prefix, closeLabel }: Props) {
  const wide = useMedia(WIDE);
  const input = useRef<HTMLInputElement>(null);
  const picked = useRef(false);
  const picking: Pick = {
    ...pick,
    onPick: (code) => {
      picked.current = navigator.onLine; // without a connection nothing comes
      onClose();
      pick.onPick(code);
    },
  };
  useEffect(() => {
    if (at) picked.current = false;
  }, [at]);
  if (!wide)
    return (
      <Window kind="sheet" open={at !== null} onOpenChange={(open) => !open && onClose()} title={s.add.title} closeLabel={closeLabel} initialFocus={input} finalFocus={() => !picked.current} contentClassName="min-h-[50dvh] gap-0 px-0 pb-4 lg:px-0">
        {at && <Search key={at.text} start={at.text} input={input} pick={picking} s={s} prefix={prefix} className="mx-4" />}
      </Window>
    );
  return (
    <Popover.Root open={at !== null} onOpenChange={(open) => !open && onClose()}>
      <Popover.Portal>
        <Popover.Positioner anchor={at?.element} side="bottom" align="start" sideOffset={at?.over ? ({ anchor }) => -anchor.height : 12} collisionPadding={16} collisionAvoidance={{ side: "none" }} className="isolate z-50">
          <Popover.Popup initialFocus={input} finalFocus={() => (at?.element.isConnected ? at.element : true)} aria-label={s.add.title} className={`flex max-w-[calc(100vw-2rem)] flex-col gap-1 outline-none ${at?.over ? "w-(--anchor-width)" : "w-138"}`}>
            {at && <Search key={at.text} start={at.text} input={input} pick={picking} s={s} prefix={prefix} floating />}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Search({ start = "", input, pick, s, prefix, floating, className = "" }: { start?: string; input: React.RefObject<HTMLInputElement | null>; pick: Pick; s: SearchStrings; prefix: string; floating?: boolean; className?: string }) {
  const [text, setText] = useState(start);
  const { field, submit, panel } = useSearchPanel({ id: "compare-add", text, setText, s, prefix, pick });
  return (
    <>
      <form role="search" onSubmit={submit} className={`flex h-(--control-lg) shrink-0 items-center gap-3 rounded-md border border-primary bg-field pr-1 pl-4 ring-3 ring-ring-halo ${className}`}>
        <SearchIcon aria-hidden strokeWidth={1.75} className="size-5 shrink-0 text-muted-foreground" />
        <input
          {...field}
          ref={input}
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={s.add.field}
          placeholder={s.add.field}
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
      </form>
      {text.trim() && (
        <div className={floating ? "max-h-[min(24rem,calc(var(--available-height)-4rem))] overflow-y-auto overscroll-contain rounded-xl border border-border-float bg-card shadow-high" : "min-h-0 flex-1 overflow-y-auto overscroll-contain"}>{panel}</div>
      )}
    </>
  );
}
