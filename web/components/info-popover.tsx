import { InfoIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Opens from the small i next to a number (CRS-11): two or three sentences that explain it, and a small `TextLink` to the
 * full method. A native `popover` opened by
 * its button, so it works on tap, with the keyboard (Esc closes, focus returns) and with screen
 * readers, and ships no client JS (PERF-03). Styles: `.info-popover` in globals.css.
 * `id` must be unique on the page. `trigger` shows something else than the i on the button (the Beta tag), with its own size
 * in `triggerClassName`.
 */
export function InfoPopover({ id, label, aria, trigger, triggerClassName, children }: { id: string; label: string; aria?: string; trigger?: ReactNode; triggerClassName?: string; children: ReactNode }) {
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={aria ?? `What "${label}" means`}
        className={`inline-flex shrink-0 items-center justify-center rounded-md ${trigger ? triggerClassName : "-m-2.5 size-11 text-muted-foreground hover:text-foreground"}`}
      >
        {trigger ?? <InfoIcon aria-hidden strokeWidth={1.75} className="size-4" />}
      </button>
      <div
        id={id}
        popover="auto"
        role="note"
        aria-label={label}
        className="info-popover w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-border-float bg-popover p-4 text-detail font-normal text-muted-foreground shadow-mid"
      >
        <p className="mb-2 text-body font-semibold text-popover-foreground">{label}</p>
        {children}
      </div>
    </>
  );
}
