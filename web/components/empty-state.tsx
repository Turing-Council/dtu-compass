import type { ReactNode } from "react";

/**
 * Centred card for a page that has nothing to show (404, unavailable, error): the compass mark, a mono eyebrow, one
 * heading, a short line and the actions (a primary and a secondary pill from `ui/button-variants`). Plain markup, no
 * hooks: the error boundaries use it too. It enters once with a CSS-only mask wipe (T5), staggered top to bottom: a rare
 * page, so it may take a moment (≤ 540 ms); reduced motion shows it at once.
 */
export function EmptyState({ eyebrow, title, actions, children }: { eyebrow: string; title: ReactNode; actions: ReactNode; children?: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-14 sm:px-6">
      <div className="glass w-full max-w-xl rounded-lg border p-6 text-center sm:p-10">
        {/* The brand master as a file, not `CompassMark`: the error boundaries ship this to every route and the inline paths cost ~2 KB (PERF-03). */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/dtu-compass-mark.svg" alt="" width={64} height={64} className="reveal-wipe-up mx-auto size-16" />
        <p className="reveal-wipe label-mono mt-6 text-muted-foreground [--i:1]">{eyebrow}</p>
        <h1 className="reveal-wipe mt-3 text-h2 text-balance [overflow-wrap:anywhere] [--i:2] sm:text-h1">{title}</h1>
        {children && <div className="reveal-wipe mt-3 text-muted-foreground [--i:3]">{children}</div>}
        {/* Opacity, not a wipe: a clip would cut the buttons' focus halo while it runs. */}
        <div className="reveal mt-8 flex flex-wrap justify-center gap-3 [--i:4]">{actions}</div>
      </div>
    </div>
  );
}
