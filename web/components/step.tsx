import type { ReactNode } from "react";

/** One step of a list that you follow from top to bottom. Put them in an <ol>. `children`: what you need for it, like a `CodeBox`. */
export function Step({ n, title, text, children }: { n: number; title: ReactNode; text?: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex gap-3.5">
      {/* The list says the number to a screen reader. */}
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-detail font-semibold tabular-nums">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
        <p className="text-body font-semibold [overflow-wrap:anywhere]">{title}</p>
        {text && <p className="text-body text-muted-foreground">{text}</p>}
        {children}
      </div>
    </li>
  );
}
