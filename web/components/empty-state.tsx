import type { ReactNode } from "react";

/**
 * When a list or a page has nothing to show: says why and gives the one next step. Never just "No data".
 * `align="left"` inside a page, `center` in an empty panel. `signal` takes a `Signal`, `actions` one primary button and at
 * most one secondary (`ui/button-variants`), `children` the text.
 * `page`: the whole page is empty (404, unavailable, error). Then the title is the h1, in a centred card under the compass
 * mark and a short line above it (`eyebrow`). Plain markup, no hooks: the error boundaries use it too. The card enters
 * once with a CSS-only mask wipe (T5), staggered top to bottom; reduced motion shows it at once.
 */
export function EmptyState({
  title,
  actions,
  children,
  ...look
}: { title: ReactNode; actions?: ReactNode; children?: ReactNode } & (
  | { page: true; eyebrow: string }
  | { page?: false; align?: "left" | "center"; signal?: ReactNode; heading?: "h2" | "h3" }
)) {
  if (!look.page) {
    const Title = look.heading ?? "h2";
    const center = look.align === "center";
    return (
      <div className={`flex flex-col gap-2 ${center ? "items-center text-center" : "items-start"}`}>
        {look.signal}
        <Title className="text-section text-balance [overflow-wrap:anywhere]">{title}</Title>
        {children && <div className="max-w-reading text-body text-muted-foreground">{children}</div>}
        {actions && <div className={`flex flex-wrap gap-2.5 pt-2.5 ${center ? "justify-center" : ""}`}>{actions}</div>}
      </div>
    );
  }
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-14 sm:px-6">
      <div className="glass w-full max-w-xl rounded-lg border p-6 text-center sm:p-10">
        {/* The brand master as a file, not `CompassMark`: the error boundaries ship this to every route and the inline paths cost ~2 KB (PERF-03). */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/dtu-compass-mark.svg" alt="" width={64} height={64} className="reveal-wipe-up mx-auto size-16" />
        <p className="reveal-wipe label-mono mt-6 text-muted-foreground [--i:1]">{look.eyebrow}</p>
        <h1 className="reveal-wipe mt-3 text-h2 text-balance [overflow-wrap:anywhere] [--i:2] sm:text-h1">{title}</h1>
        {children && <div className="reveal-wipe mt-3 text-muted-foreground [--i:3]">{children}</div>}
        {/* Opacity, not a wipe: a clip would cut the buttons' focus ring while it runs. */}
        <div className="reveal mt-8 flex flex-wrap justify-center gap-3 [--i:4]">{actions}</div>
      </div>
    </div>
  );
}
