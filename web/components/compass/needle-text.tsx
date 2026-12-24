import type { ReactNode } from "react";

/**
 * Says in words what the needle points at, as a card. The dial is hidden from screen readers, so this is the whole
 * message: a polite live region that is read out when the course changes. The card is one link; the list of results is the
 * keyboard's way in. `when`, `work` and `children` (the numbers on the right) may come later: the card keeps its height.
 */
export function NeedleText({ lead, code, title, href, when, work, children, className = "" }: { lead: string; code: string; title: string | null; href: string; when?: string; work?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div aria-live="polite" aria-atomic className={className}>
      <a
        href={href}
        className="tactile-sm flex min-h-21 items-center justify-between gap-3 rounded-xl border bg-background px-3.5 py-2.5 hover:border-input lg:min-h-26 lg:gap-4 lg:px-4 lg:py-3.5"
      >
        <span className="flex min-w-0 flex-col lg:gap-1">
          <span className="text-tiny text-muted-foreground">{`${lead} `}</span>
          <span className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 rounded-sm bg-muted px-1.5 py-[3px] text-center text-detail font-semibold tabular-nums max-lg:sr-only lg:min-w-[3.625rem]">{code}</span>{" "}
            <span className="line-clamp-2 min-w-0 text-body font-semibold [overflow-wrap:anywhere] lg:line-clamp-1">{title ?? "\u00a0"}</span>
          </span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-detail text-muted-foreground">
            <span>
              <span aria-hidden className="lg:hidden">
                {code}
                {when && " · "}
              </span>
              {/* A dash is a place to break a line; hours stay together. */}
              {when?.replaceAll("–", "\u2060–\u2060") || "\u00a0"}
            </span>
            {work && <span className="max-lg:hidden">{work}</span>}
          </span>
        </span>
        {children && <span className="flex shrink-0 items-center gap-4">{children}</span>}
      </a>
    </div>
  );
}
