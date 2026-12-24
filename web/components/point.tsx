import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** One thing to know, with an icon beside it. In a `PointCard`, or in a <ul>. */
export function Point({ icon: Icon, title, text }: { icon: LucideIcon; title: ReactNode; text: ReactNode }) {
  return (
    <li className="flex gap-3">
      <Icon aria-hidden strokeWidth={1.75} className="mt-px size-5 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-body font-semibold">{title}</p>
        <p className="text-detail text-muted-foreground">{text}</p>
      </div>
    </li>
  );
}

/** A card with a few points under one title. */
export function PointCard({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-5 rounded-xl border bg-card p-(--card-pad)">
      <h2 id={id} className="text-card-title">
        {title}
      </h2>
      <ul className="flex flex-col gap-5">{children}</ul>
    </section>
  );
}
