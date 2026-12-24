import { MARK } from "@/lib/brand";

/**
 * The DTU Compass mark (#26): a ring and a needle, the red half points up and right. Inline, so it takes the colours of
 * the theme: the ring and the dark half are the text colour, the red half is `primary`, or `footer-accent` in the dark
 * footer (`on="footer"`). Icon files are drawn from the same shapes (scripts/brand-icons.mjs).
 * Decorative by default (`needleClassName` moves the needle on the 404 page); pass `title` when the mark stands alone as a link or image. No `cn` here: the error boundaries ship
 * this to every route (PERF-03).
 */
export function CompassMark({ on = "page", title, className = "size-8", needleClassName }: { on?: "page" | "footer"; title?: string; className?: string; needleClassName?: string }) {
  return (
    <svg
      viewBox={`0 0 ${MARK.box} ${MARK.box}`}
      className={`shrink-0 ${className}`}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <circle cx="16" cy="16" r={MARK.ring.r} fill="none" stroke="currentColor" strokeWidth={MARK.ring.width} />
      <g className={needleClassName}>
        <path d={MARK.red} className={on === "footer" ? "fill-footer-accent" : "fill-primary"} />
        <path d={MARK.dark} fill="currentColor" />
      </g>
    </svg>
  );
}

/** Mark and name, for the header and the footer. `nameClassName` styles the name (the header shows only the mark on a phone with much larger text). */
export function Logo({ on, nameClassName = "" }: { on?: "page" | "footer"; nameClassName?: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <CompassMark on={on} />
      <span className={`font-heading text-lg leading-7 font-semibold tracking-[-0.005em] whitespace-nowrap lg:text-[1.375rem] ${nameClassName}`}>
        <span className="font-logo font-light">DTU</span> Compass
      </span>
    </span>
  );
}
