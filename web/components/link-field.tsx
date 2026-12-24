"use client";

import { type ReactNode, useId, useRef } from "react";
import { useLater } from "./use-later";

export type SheetLink = { href: string; label: string; current: boolean };

/** Only when it is needed: the window it opens is most of the size of a text page (PERF-03). */
const load = () => import("./link-sheet");

/**
 * A field that looks like a select and opens links in a sheet, for a phone: where you can go on this page, or which version of
 * it you see. `value` stands in the field, `label` above it (leave it out when the value says it all). Server code passes
 * `box` and `arrow` (components/ui/select-box.tsx), so their code stays off the page.
 */
export function LinkField({ label, value, title, links, current, closeLabel, box, arrow }: { label?: string; value: string; title: string; links: readonly SheetLink[]; current: "location" | "true"; closeLabel: string; box: string; arrow: ReactNode }) {
  const sheet = useLater(load);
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
        aria-labelledby={label ? `${id}-label ${id}` : undefined}
        {...sheet.button}
        className={box}
      >
        {value}
        {arrow}
      </button>
      {sheet.Part && <sheet.Part open={sheet.open} onOpenChange={sheet.setOpen} title={title} links={links} current={current} closeLabel={closeLabel} field={field} />}
      {sheet.problem}
    </div>
  );
}
