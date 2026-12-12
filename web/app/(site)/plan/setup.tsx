"use client";

import { CircleCheck, X } from "lucide-react";
import { useState } from "react";
import { type progress, STEP_IDS, type StepId } from "@/lib/onboarding";
import { BTN, fill, type S } from "./shared";

const LINK = "inline-flex min-h-9 items-center px-1 text-caption text-link underline underline-offset-4 hover:no-underline max-md:min-h-11";

/**
 * "Get set up" (PLAN-08, AGT-12): a signed-in student's three steps to use the planner through their own AI. Only the
 * next undone step shows its hint and one action; the rest are a title each. `empty`: the start options are on screen,
 * so step 2 also offers the paste box there.
 */
export function Setup({
  s,
  prefix,
  steps,
  empty,
  onReviewed,
  onDismiss,
}: {
  s: S;
  prefix: string;
  steps: ReturnType<typeof progress> & { next: StepId };
  empty: boolean;
  onReviewed: () => void;
  onDismiss: () => void;
}) {
  const { done, next, count } = steps;
  const title: Record<StepId, string> = { connect: s.setupConnect, import: s.setupImport, review: s.setupReview };
  const hint: Record<StepId, string> = { connect: s.setupConnectHint, import: s.setupImportHint, review: s.setupReviewHint };
  return (
    <section aria-labelledby="setup-h" className="glass mt-6 rounded-lg border p-4 md:px-5">
      <div className="flex items-center gap-3">
        <h2 id="setup-h" className="min-w-0 font-semibold">
          {fill(s.setupH, { n: count, total: STEP_IDS.length })}
        </h2>
        <div aria-hidden className="h-1 min-w-8 flex-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary" style={{ width: `${(count / STEP_IDS.length) * 100}%` }} />
        </div>
        <button type="button" aria-label={s.dismiss} title={s.dismiss} onClick={onDismiss} className="-my-2 -mr-2 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-glass-hover hover:text-foreground max-md:size-11">
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <ol className="mt-2 flex flex-col">
        {STEP_IDS.map((id, i) => (
          <li key={id} className="flex gap-3 py-1.5">
            {done[id] ? (
              <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            ) : (
              <span aria-hidden className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-border-strong text-[0.6875rem] font-medium">
                {i + 1}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className={done[id] ? "text-muted-foreground line-through decoration-1" : id === next ? "font-medium" : undefined}>
                {title[id]}
                {done[id] && <span className="sr-only"> ({s.setupDone})</span>}
              </p>
              {id === next && (
                <>
                  <p className="mt-0.5 text-caption font-normal text-muted-foreground">{hint[id]}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    {id === "connect" && (
                      <a href={`${prefix}/connect`} className={BTN}>
                        {s.setupConnectAction}
                      </a>
                    )}
                    {id === "import" && <CopyPrompt s={s} text={s.setupImportPrompt} />}
                    {id === "import" && empty && (
                      <a
                        href="#start-import"
                        className={LINK}
                        onClick={(e) => {
                          e.preventDefault();
                          document.getElementById("start-import")?.focus();
                        }}
                      >
                        {s.setupPaste}
                      </a>
                    )}
                    {id === "review" && <CopyPrompt s={s} text={s.setupReviewPrompt} onCopied={onReviewed} />}
                  </div>
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Copies a prompt; "Copied" shows for a moment before `onCopied`. Without clipboard access the text is shown to copy by hand. */
function CopyPrompt({ s, text, onCopied }: { s: S; text: string; onCopied?: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={BTN}
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => {
            setCopied(true);
            setTimeout(() => {
              setCopied(false);
              onCopied?.();
            }, 1500);
          },
          () => {
            prompt(s.setupCopyByHand, text);
            onCopied?.();
          },
        )
      }
    >
      <span aria-live="polite">{copied ? s.setupCopied : s.setupCopy}</span>
    </button>
  );
}
