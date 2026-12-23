import { Check, Info, TriangleAlert } from "lucide-react";
import { Bang } from "@/components/icons";

export type SignalKind = "problem" | "warning" | "tip" | "good";

const LOOK = {
  problem: ["bg-bad text-primary-foreground", Bang],
  warning: ["bg-check-surface text-check-text", TriangleAlert],
  tip: ["bg-good-surface text-good-text", Info],
  good: ["bg-good-surface text-good-text", Check],
} as const;

/** The round mark in front of a message. Shape and colour both carry the meaning; `label` names it where no words do. */
export function Signal({ kind, size = "md", label, className = "" }: { kind: SignalKind; size?: "md" | "sm"; label?: string; className?: string }) {
  const [colour, Icon] = LOOK[kind];
  return (
    <span role={label ? "img" : undefined} aria-label={label} className={`inline-flex shrink-0 items-center justify-center rounded-full ${size === "md" ? "size-6" : "size-4"} ${colour} ${className}`}>
      <Icon aria-hidden strokeWidth={kind === "problem" ? undefined : 1.75} className={size === "sm" ? "size-3" : kind === "problem" ? "size-5" : "size-4"} />
    </span>
  );
}
