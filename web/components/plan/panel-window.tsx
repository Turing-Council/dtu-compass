"use client";

import type { ComponentProps, ReactNode } from "react";
import { useMedia, WIDE } from "@/components/motion/use-media";
import { Window } from "@/components/ui/dialog";
import { Popover, PopoverClose, PopoverContent, PopoverTitle } from "@/components/ui/popover";

/** What every window of a plan takes. `finalFocus`: where the focus goes when it closes (use-planner.ts `windowFocus`). */
export type WindowProps = { open: boolean; onOpenChange: (open: boolean) => void; finalFocus?: ComponentProps<typeof Window>["finalFocus"] };

/**
 * A small window that hangs on the button that opened it (`anchor`), at the button's right edge. Below 1024 px, or when
 * there is no such button, it is a sheet or a window in the middle.
 */
export function PanelWindow({ open, onOpenChange, finalFocus, anchor, title, closeLabel, children }: WindowProps & { anchor?: () => Element | null; title: string; closeLabel: string; children: ReactNode }) {
  const wide = useMedia(WIDE);
  if (!wide || !anchor)
    return (
      <Window open={open} onOpenChange={onOpenChange} finalFocus={finalFocus} title={title} closeLabel={closeLabel} contentClassName="gap-3.5">
        {children}
      </Window>
    );
  // The focus stays inside: after the last button there is no trigger to go on to. Base UI asks for a button that closes it, for a
  // screen reader on a touch screen; the keyboard has Esc, so Tab does not stop there.
  return (
    <Popover
      modal="trap-focus"
      open={open}
      onOpenChange={(next, e) => {
        // A press on its own button: the button decides, or the panel would close and open again at once.
        if (!next && e.reason === "outside-press" && e.event.target instanceof Node && anchor()?.contains(e.event.target)) return e.cancel();
        onOpenChange(next);
      }}
    >
      <PopoverContent anchor={anchor} align="end" sideOffset={8} finalFocus={finalFocus} className="max-h-(--available-height) w-95 gap-3.5 overflow-y-auto p-5 text-body">
        <PopoverTitle render={<h2 />} className="text-card-title">
          {title}
        </PopoverTitle>
        {children}
        <PopoverClose tabIndex={-1} className="sr-only">
          {closeLabel}
        </PopoverClose>
      </PopoverContent>
    </Popover>
  );
}
