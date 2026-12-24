import { Check, ChevronDown, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

/** The look of a chip, for links and <summary> elements that are chips too. No colour or weight of its own is added on top. */
export const chipClass = (on = false) =>
  `tactile-sm inline-flex min-h-(--control-md) items-center gap-1.5 rounded-md border bg-field px-3.5 text-detail select-none [&_svg]:size-4 [&_svg]:shrink-0 disabled:pointer-events-none disabled:opacity-45 ${
    on ? "border-primary font-semibold text-link hover:bg-accent" : "border-input font-medium text-foreground hover:bg-muted aria-expanded:bg-muted"
  }`;

/**
 * A quick filter. `choose` opens a menu. `on` is a chosen value: press it to remove it (say so in `aria-label`). `toggle`
 * switches one thing; pass `pressed`, and it looks like `on` with a tick in place of the cross.
 */
export function Chip({
  kind,
  pressed,
  count,
  className = "",
  children,
  ...props
}: Omit<ComponentProps<"button">, "type"> & { count?: ReactNode } & ({ kind: "choose" | "on"; pressed?: undefined } | { kind: "toggle"; pressed: boolean })) {
  const Icon = kind === "choose" ? ChevronDown : kind === "on" ? X : pressed ? Check : null;
  return (
    <button type="button" aria-pressed={pressed} className={`${chipClass(kind === "on" || pressed)} ${className}`} {...props}>
      {children}
      {count != null && <span className="font-normal text-muted-foreground tabular-nums">{count}</span>}
      {Icon && <Icon aria-hidden strokeWidth={1.75} />}
    </button>
  );
}
