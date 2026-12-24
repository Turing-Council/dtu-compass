import { cn } from "@/lib/utils";

/** The needle of the compass on a scale: it points at what is usual at DTU. Decorative, the words stand below the scale. */
export function NeedleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 20" width="12" height="20" fill="none" aria-hidden className={cn("shrink-0", className)}>
      <path d="M0.5 0H11.5L6 20L0.5 0Z" className="fill-card" />
      <path d="M2.5 1.5H9.5L6 17L2.5 1.5Z" className="fill-foreground" />
    </svg>
  );
}
