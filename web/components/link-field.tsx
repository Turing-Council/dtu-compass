"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useId, useRef, useState } from "react";

export type SheetLink = { href: string; label: string; current: boolean };

const load = () => import("./link-sheet");
/** Only when it is needed: the window it opens is most of the size of a text page (PERF-03). */
const LinkSheet = dynamic(load, { ssr: false });

/**
 * A field that looks like a select and opens links in a sheet, for a phone: where you can go on this page, or which version of
 * it you see. `value` stands in the field, `label` above it (leave it out when the value says it all). Server code passes
 * `box` and `arrow` (components/ui/select-box.tsx), so their code stays off the page.
 */
export function LinkField({ label, value, title, links, current, closeLabel, box, arrow }: { label?: string; value: string; title: string; links: readonly SheetLink[]; current: "location" | "true"; closeLabel: string; box: string; arrow: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);
  const field = useRef<HTMLButtonElement>(null);
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <span id={`${id}-label`} className="text-detail font-semibold">
          {label}
        </span>
      )}
      <button
        ref={field}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={label ? `${id}-label ${id}` : undefined}
        onPointerDown={() => void load()}
        onFocus={() => void load()}
        onClick={() => {
          setWanted(true);
          setOpen(true);
        }}
        className={box}
      >
        {value}
        {arrow}
      </button>
      {wanted && <LinkSheet open={open} onOpenChange={setOpen} title={title} links={links} current={current} closeLabel={closeLabel} field={field} />}
    </div>
  );
}
