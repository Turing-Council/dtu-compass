import type { ReactNode } from "react";
import { shareText } from "@/components/split-bar";
import { countText, fill } from "@/lib/format";
import { percentShares } from "@/lib/grades";
import type { PartLabels } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const FILL = ["bg-scale-1", "bg-scale-2", "bg-scale-3", "bg-scale-4", "bg-scale-5"];

/**
 * One question of the evaluation: how many disagree, the five answers as one bar, how many agree. `counts` go from
 * "strongly disagree" to "strongly agree". Below `minAnswers` shares say nothing: only the number of answers.
 */
export function AnswerRow({ question, counts, minAnswers, labels, className }: { question: ReactNode; counts: readonly number[]; minAnswers: number; labels: Pick<PartLabels, "agree" | "disagree" | "answers" | "locale" | "tag">; className?: string }) {
  const n = counts.reduce((s, x) => s + x, 0);
  const shares = percentShares(counts);
  const side = (from: number) => fill(from ? labels.agree : labels.disagree, { n: shareText(counts[from] + counts[from + 1], shares[from] + shares[from + 1], labels.locale) });
  return (
    <div className={cn("grid grid-cols-2 items-center gap-x-4 gap-y-2 border-t py-3.5 text-detail tabular-nums lg:max-xl:gap-x-2.5 lg:grid-cols-[minmax(0,1fr)_6rem_12rem_5.5rem] xl:grid-cols-[minmax(0,1fr)_6rem_14.375rem_5.5rem]", className)}>
      <p className="text-body max-lg:col-span-2">{question}</p>
      {n < minAnswers ? (
        <p className="text-muted-foreground max-lg:col-span-2 lg:col-span-3 lg:text-right">{countText(n, labels.answers, labels.tag)}</p>
      ) : (
        <>
          <p className="text-muted-foreground max-lg:order-2 lg:text-right">{side(0)}</p>
          <div aria-hidden className="flex h-5 gap-0.5 overflow-hidden rounded-xs max-lg:order-1 max-lg:col-span-2">
            {counts.map((x, i) => x > 0 && <span key={i} className={cn("min-w-1 basis-0", FILL[i])} style={{ flexGrow: x }} />)}
          </div>
          <p className="font-semibold max-lg:order-3 max-lg:text-right">{side(3)}</p>
        </>
      )}
    </div>
  );
}
