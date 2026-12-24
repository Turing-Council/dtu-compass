import Link from "next/link";
import type { MouseEvent } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import { countText, fill } from "@/lib/format";
import type { PartLabels } from "@/lib/i18n";

type Labels = Pick<PartLabels, "showing" | "showMore" | "loading" | "loadProblem" | "tryAgain" | "all" | "allAtOnce" | "closest" | "showMoreShort" | "tag">;

/** A plain press adds the courses here; a press for a new tab or window stays the browser's. */
function stay(e: MouseEvent, then?: () => void) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  then?.();
}

/**
 * The end of a list of courses: how many are shown, and the next ones. `href` is a normal link to the next part, so it
 * works before and without scripts; a client list gives `onMore` too. When everything is shown it only says so.
 */
export function ListEnd({
  shown,
  total,
  step,
  state = "ready",
  href,
  onMore,
  atOnce,
  closest,
  later,
  labels,
}: {
  shown: number;
  total: number;
  /** How many the next part has at most. */
  step: number;
  state?: "ready" | "loading" | "problem";
  href?: string;
  onMore?: () => void;
  /** Everything fitted on the first page. */
  atOnce?: boolean;
  /** A list by likeness, where "all" says nothing: "Showing the 10 closest courses". */
  closest?: boolean;
  /** Not the first page of the list (a link without scripts): how many came before is not known, so nothing is counted. */
  later?: boolean;
  labels: Labels;
}) {
  const n = (v: number) => v.toLocaleString(labels.tag);
  const next = Math.min(step, total - shown);
  const done = later ? !href && !onMore : next <= 0;
  const cls = `${buttonVariants({ variant: "secondary" })} max-lg:w-full`;
  const word = state === "loading" ? labels.loading : state === "problem" ? labels.tryAgain : closest || later ? labels.showMoreShort : fill(labels.showMore, { n: n(next) });
  return (
    <div className="flex flex-col items-center gap-3 pt-4 text-center">
      <p role="status" className="text-detail text-muted-foreground tabular-nums empty:hidden">
        {state === "problem" ? labels.loadProblem : later ? null : closest ? countText(shown, labels.closest, labels.tag) : done ? countText(total, atOnce ? labels.allAtOnce : labels.all, labels.tag) : fill(labels.showing, { n: n(shown), total: n(total) })}
      </p>
      {done ? null : href ? (
        <Link prefetch={false} scroll={false} href={href} className={cls} aria-disabled={state === "loading" || undefined} onClick={onMore && ((e) => stay(e, state === "loading" ? undefined : onMore))}>
          {word}
        </Link>
      ) : onMore ? (
        <button type="button" className={cls} disabled={state === "loading"} onClick={onMore}>
          {word}
        </button>
      ) : null}
    </div>
  );
}
