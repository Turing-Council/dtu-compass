"use client";

import { BookmarkIcon } from "lucide-react";
import { toast } from "@/components/toast";
import { fill } from "@/lib/format";
import type { PartLabels } from "@/lib/i18n";
import { setSavedHere } from "@/lib/saved";
import { useSaved } from "./use-saved";

export { useSaved };

/** The bookmark of a course. Its name stays "Save 02451"; `aria-pressed` says whether it is saved. */
export function SaveButton({ code, labels, onProblem, onChange }: { code: string; labels: Pick<PartLabels, "save" | "saveProblem">; /** The browser did not keep it: say it another way than with a message. */ onProblem?: () => void; /** After the browser kept it. */ onChange?: (saved: boolean) => void }) {
  const saved = useSaved().includes(code);
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={fill(labels.save, { code })}
      onClick={() => {
        if (setSavedHere(code, !saved)) onChange?.(!saved);
        else if (onProblem) onProblem();
        else toast({ kind: "problem", text: labels.saveProblem });
      }}
      className="inline-flex size-(--control-sm) items-center justify-center rounded-md hover:bg-muted focus-visible:bg-card aria-pressed:text-primary"
    >
      <BookmarkIcon aria-hidden strokeWidth={1.75} className="size-5" fill={saved ? "currentColor" : "none"} />
    </button>
  );
}
