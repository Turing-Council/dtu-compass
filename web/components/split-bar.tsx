import type { ReactNode } from "react";
import { Key } from "@/components/key";
import { passShares, percentShares, shareLabel } from "@/lib/grades";
import type { PartLabels } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Kind = "passed" | "failed" | "absent" | "less" | "expected" | "more";

const LOOK = { passed: "passed", failed: "failed", absent: "absent", less: "less", expected: "absent", more: "more" } as const;
const FILL: Record<Kind, string> = {
  passed: "bg-chart-pass",
  failed: "border-[1.5px] border-chart-fail bg-card",
  absent: "bg-chart-absent",
  less: "bg-good",
  expected: "bg-chart-absent",
  more: "bg-bad",
};

/** One bar in two or three parts with their shares and words below: who signed up, or how much time students used. */
export function SplitBar({ parts, labels, className }: { parts: { kind: Kind; count: number }[]; labels: Pick<PartLabels, "split" | "locale">; className?: string }) {
  const shares = (parts[0]?.kind === "passed" ? passShares : percentShares)(parts.map((p) => p.count));
  if (parts.every((p) => p.count === 0)) return null;
  const word = (kind: Kind): ReactNode =>
    kind === "less" || kind === "more" ? (
      <>
        <span className="lg:hidden">{labels.split[`${kind}Short`]}</span>
        <span className="max-lg:hidden">{labels.split[kind]}</span>
      </>
    ) : (
      labels.split[kind]
    );
  return (
    <div className={cn("flex min-w-0 flex-col gap-2.5", className)}>
      <div aria-hidden className="flex h-5 gap-0.5 overflow-hidden rounded-xs">
        {parts.map((p) => p.count > 0 && <span key={p.kind} className={cn("min-w-1 basis-0 first:rounded-l-xs last:rounded-r-xs", FILL[p.kind])} style={{ flexGrow: p.count }} />)}
      </div>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 lg:gap-x-5">
        {parts.map((p, i) => (
          <li key={p.kind}>
            <Key mark={LOOK[p.kind]} value={shareText(p.count, shares[i], labels.locale)}>
              {word(p.kind)}
            </Key>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "74%", "<1%"; Danish "74 %". */
export const shareText = (count: number, share: number, locale: string) => shareLabel(count, share).replaceAll("%", locale === "da" ? "\u00a0%" : "%");
