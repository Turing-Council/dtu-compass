import type { ReactNode } from "react";

/** How one number is made: what it is, the formula itself, and the numbers of a real course (`example`). */
export function Formula({ name, text, formula, example }: { name: string; text: ReactNode; formula?: string; example?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border bg-card p-(--card-pad) print:break-inside-avoid">
      <h3 className="text-body font-semibold">{name}</h3>
      <p className="text-body text-secondary-foreground">{text}</p>
      {formula && <p className="rounded-md bg-muted px-3.5 py-2.5 font-mono text-code [overflow-wrap:anywhere]">{formula}</p>}
      {example && <p className="text-small text-muted-foreground tabular-nums">{example}</p>}
    </div>
  );
}
