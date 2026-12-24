import type { ReactNode } from "react";
import { SectionHead } from "@/components/section-head";
import { ANCHOR } from "@/components/text-section";
import { cn } from "@/lib/utils";

/** A white card of the course page with its title, and room for one thing on the right. `id` is its address (`#grades`). */
export function Card({ id, title, side, children, className }: { id: string; title: ReactNode; side?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={cn("flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 lg:p-6", ANCHOR, className)}>
      <SectionHead id={`${id}-h`} title={title}>
        {side}
      </SectionHead>
      {children}
    </section>
  );
}

/** A grey box that says why there is nothing to see, like the one in `GradeChart`. */
export function Note({ title, text }: { title: string; text?: string | null }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-muted px-6 py-5">
      <p className="text-body font-semibold">{title}</p>
      {text && <p className="text-detail text-muted-foreground">{text}</p>}
    </div>
  );
}

/** What DTU wrote, marked as theirs: a line on the left and "In DTU's own words" above it. */
export function Quote({ from, lang, children }: { from: string; /** `textLang` of the text. */ lang?: string; children: ReactNode }) {
  return (
    <figure className="flex flex-col gap-0.5 border-l-2 border-border-strong pl-4">
      <figcaption className="text-detail text-muted-foreground">{from}</figcaption>
      <blockquote lang={lang} className="min-w-0 text-body [overflow-wrap:anywhere]">{children}</blockquote>
    </figure>
  );
}

/** The small grey line under a chart. */
export const Small = ({ children }: { children: ReactNode }) => <p className="text-small text-muted-foreground">{children}</p>;
