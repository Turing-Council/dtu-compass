import { ArrowRight, ChevronRight, Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { keepTimes } from "@/components/keep-times";
import { Signal, type SignalKind } from "@/components/signal";

/** One finding with room for it: the mark, what it is, and what can be done about it on the right (`children`, small buttons). */
export function CheckRow({ kind, title, text, children, ...props }: { kind: SignalKind; title: ReactNode; text?: ReactNode; children?: ReactNode; "data-check"?: string }) {
  return (
    <li {...props} className={`flex items-center gap-3.5 border-t px-4 py-3.5 lg:px-5 ${kind === "problem" ? "bg-bad-surface" : ""}`}>
      <Signal kind={kind} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 [overflow-wrap:anywhere]">
        <p className="text-body font-semibold">{keepTimes(title)}</p>
        {text && <p className="text-detail text-muted-foreground">{keepTimes(text)}</p>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 max-xl:max-w-1/2">{children}</div>}
    </li>
  );
}

/** The same on a phone: only what it is. A press opens the sheet with the rest (`onOpen`), or takes something back (`action`). */
export function ShortCheckRow({ kind, title, onOpen, action, ...props }: { kind: SignalKind; title: ReactNode; onOpen?: () => void; action?: ReactNode; "data-check"?: string }) {
  const inside = (
    <>
      <Signal kind={kind} />
      <span className="min-w-0 flex-1 text-detail [overflow-wrap:anywhere]">{keepTimes(title)}</span>
    </>
  );
  return (
    <li {...props}>
      {onOpen ? (
        <button type="button" onClick={onOpen} className="flex min-h-11 w-full items-center gap-3 rounded-md py-1 text-left">
          {inside}
          <ChevronRight aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />
        </button>
      ) : (
        <div className="flex min-h-11 items-center gap-3 py-1">
          {inside}
          {action}
        </div>
      )}
    </li>
  );
}

const ICON = { move: ArrowRight, remove: Trash2, add: Plus };

/** One way out of a clash: what it does, and what that means. */
export function FixOption({ icon, label, detail, onClick }: { icon: keyof typeof ICON; label: string; detail?: string; onClick: () => void }) {
  const Icon = ICON[icon];
  return (
    <button type="button" onClick={onClick} className="flex min-h-12 w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-muted">
      <Icon aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />
      <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
        <span className="text-body">{label}</span>
        {detail && <span className="text-small text-muted-foreground">{detail}</span>}
      </span>
    </button>
  );
}
