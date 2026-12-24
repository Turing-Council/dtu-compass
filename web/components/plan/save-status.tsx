import { Check, LoaderCircle, TriangleAlert } from "lucide-react";

export type SaveState = "saved" | "saving" | "failed";

/** Whether the last change of the plan is kept: one word beside its name. The banner under the head says more when it is not. */
export function SaveStatus({ state, s }: { state: SaveState; s: Record<string, string> }) {
  const [Icon, look, text] = {
    saved: [Check, "text-good-text", s.savedShort] as const,
    saving: [LoaderCircle, "text-muted-foreground", s.savingShort] as const,
    failed: [TriangleAlert, "text-check-text", s.notSavedShort] as const,
  }[state];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 text-detail font-semibold ${look}`}>
      <Icon aria-hidden strokeWidth={1.75} className={`size-4 ${state === "saving" ? "animate-spin motion-reduce:animate-none" : ""}`} />
      {text}
    </span>
  );
}
