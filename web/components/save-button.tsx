"use client";

import { BookmarkIcon } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { fill } from "@/lib/format";
import type { PartLabels } from "@/lib/i18n";
import { parseSaved, readSaved, setSavedHere, subscribeSaved } from "@/lib/saved";
import { cn } from "@/lib/utils";

const read = () => readSaved(() => localStorage);
const onServer = () => null;

/** The saved codes in this browser, last saved first; follows every bookmark on the page and other tabs. Empty on the server. */
export function useSaved(): string[] {
  const raw = useSyncExternalStore(subscribeSaved, read, onServer);
  return useMemo(() => parseSaved(raw).codes, [raw]);
}

/** The bookmark of a course. Its name stays "Save 02451"; `aria-pressed` says whether it is saved. */
export function SaveButton({ code, labels, onProblem, className }: { code: string; labels: Pick<PartLabels, "save" | "saveProblem">; /** The browser did not keep it: show it another way than the small text below the button. */ onProblem?: () => void; className?: string }) {
  const saved = useSaved().includes(code);
  const [problem, setProblem] = useState(false);
  return (
    <span className={cn("relative inline-flex", className)}>
      <button
        type="button"
        aria-pressed={saved}
        aria-label={fill(labels.save, { code })}
        onClick={() => {
          const ok = setSavedHere(code, !saved);
          setProblem(!ok && !onProblem);
          if (!ok) onProblem?.();
        }}
        className="inline-flex size-(--control-sm) items-center justify-center rounded-md hover:bg-muted focus-visible:bg-card aria-pressed:text-primary"
      >
        <BookmarkIcon aria-hidden strokeWidth={1.75} className="size-5" fill={saved ? "currentColor" : "none"} />
      </button>
      <span role="status" className={problem ? "absolute top-full right-0 z-20 mt-1 w-60 rounded-md border border-border-float bg-card p-2.5 text-small" : "sr-only"}>
        {problem && labels.saveProblem}
      </span>
    </span>
  );
}
