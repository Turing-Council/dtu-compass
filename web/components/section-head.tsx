import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The title of a card or a section, with room for one thing on the right: a link, a tag or a menu. */
export function SectionHead({ title, id, as: Heading = "h2", children, className }: { title: ReactNode; id?: string; as?: "h2" | "h3"; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5", className)}>
      {/* It wraps between words first; what stands on the right goes under it only when its longest word has no room. */}
      <Heading id={id} className="min-w-0 flex-[1_1_min-content] font-heading text-card-title text-balance">
        {title}
      </Heading>
      {children && <div className="flex shrink-0 items-center">{children}</div>}
    </div>
  );
}
