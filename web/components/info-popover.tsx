import { InfoIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Explanation toggletip for a metric (CRS-11): formula and data source. A native `popover` opened by
 * its button, so it works on tap, with the keyboard (Esc closes, focus returns) and with screen
 * readers, and ships no client JS (PERF-03). Styles: `.info-popover` in globals.css.
 * `id` must be unique on the page.
 */
export function InfoPopover({ id, label, aria, children }: { id: string; label: string; aria?: string; children: ReactNode }) {
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={aria ?? `What "${label}" means`}
        className="-m-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
      >
        <InfoIcon aria-hidden className="size-3.5" />
      </button>
      <div
        id={id}
        popover="auto"
        role="note"
        aria-label={label}
        className="info-popover w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-border-float bg-popover p-3 text-caption font-normal text-popover-foreground"
      >
        <p className="mb-1 font-medium">{label}</p>
        {children}
      </div>
    </>
  );
}
