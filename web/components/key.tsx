import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const MARK = {
  passed: "rounded-[3px] bg-chart-pass",
  failed: "rounded-[3px] border-[1.5px] border-chart-fail bg-card",
  absent: "rounded-[3px] bg-chart-absent",
  "scale-1": "rounded-[3px] bg-scale-1",
  "scale-2": "rounded-[3px] bg-scale-2",
  "scale-3": "rounded-[3px] bg-scale-3",
  "scale-4": "rounded-[3px] bg-scale-4",
  "scale-5": "rounded-[3px] bg-scale-5",
  programme: "rounded-[3px] bg-cat-programme",
  foundation: "rounded-[3px] bg-cat-foundation",
  elective: "rounded-[3px] bg-cat-elective",
  thesis: "rounded-[3px] bg-cat-thesis",
  // More or less time than expected
  less: "rounded-[3px] bg-good",
  more: "rounded-[3px] bg-bad",
  // Courses on the compass
  light: "rounded-full bg-good",
  normal: "rounded-full bg-chart-normal",
  heavy: "rounded-full bg-bad",
};

/** What a colour in a chart means: a small mark and its word, with a value in front when there is one. */
export function Key({ mark, value, children, className }: { mark: keyof typeof MARK; value?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-detail text-muted-foreground tabular-nums", className)}>
      <span aria-hidden className={cn("size-2.5 shrink-0", MARK[mark])} />
      <span>
        {value != null && <strong className="font-semibold text-foreground">{value} </strong>}
        {children}
      </span>
    </span>
  );
}
