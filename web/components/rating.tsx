import { StarFilled } from "@/components/icons";
import { countText, fill, fixed } from "@/lib/format";
import type { PartLabels } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** What students gave the course: a star, the average of 5 and how many answered. From too few answers there is no number. */
export function Rating({ value, votes, minAnswers, labels, className }: { value: number | null; votes: number | null; /** `thresholds.minShareN` */ minAnswers: number; labels: Pick<PartLabels, "ratingIs" | "noRating" | "answers" | "tag" | "tile">; className?: string }) {
  if (value == null) return <span className={cn("text-detail text-muted-foreground", className)}>{labels.noRating}</span>;
  if (votes == null || votes < minAnswers) return <span className={cn("text-detail text-muted-foreground", className)}>{labels.tile.few}</span>;
  const shown = fixed(value, 1, labels.tag)!;
  return (
    <span className={cn("inline-flex items-center gap-1 text-detail tabular-nums", className)}>
      <StarFilled className="size-[1.125rem] shrink-0 text-star" />
      <span className="sr-only">
        {`${fill(labels.ratingIs, { n: shown })}, ${countText(votes, labels.answers, labels.tag)}`}
      </span>
      <span aria-hidden className="font-semibold">
        {shown}
      </span>
      <span aria-hidden className="text-muted-foreground">
        ({votes.toLocaleString(labels.tag)})
      </span>
    </span>
  );
}
