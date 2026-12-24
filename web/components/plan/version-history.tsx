"use client";

import { MessageCircle, Pencil } from "lucide-react";
import type { ReactNode } from "react";
import { Banner } from "@/components/banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Window } from "@/components/ui/dialog";
import type { VersionRow } from "@/lib/plan-history";
import { fill, type Locale, type S } from "@/lib/plan-text";
import { whenText } from "@/lib/plan-words";
import type { WindowProps } from "./panel-window";

export type VersionHistoryProps = WindowProps & {
  /** t.plan.windows */
  s: S;
  locale: Locale;
  /** The plan's name. */
  name: string;
  /** Newest first (lib/plan-history.ts `localVersions`, `accountVersions`); null while they load, "failed" when they can't. */
  versions: VersionRow[] | "failed" | null;
  /** Why they can't, when trying again would not help. */
  failed?: ReactNode;
  onRetry?: () => void;
  /** "Go back to this": makes that version the newest one, so nothing is lost. `when`: its time in words. */
  onGoBack: (row: VersionRow, when: string) => void;
};

/** "Version history" (PLAN-10): what was changed, when and by whom, and a way back. */
export function VersionHistory({ s, locale, name, versions, failed, onRetry, onGoBack, ...props }: VersionHistoryProps) {
  const now = new Date().getTime();
  return (
    <Window kind="drawer" {...props} title={s.historyTitle} text={fill(s.historyText, { name })} closeLabel={s.close} contentClassName="gap-0">
      {versions === null ? (
        <p role="status" className="py-3.5 text-detail text-muted-foreground">
          {s.historyLoading}
        </p>
      ) : versions === "failed" ? (
        <Banner
          tone="problem"
          role="alert"
          title={failed ?? s.historyFailed}
          action={
            !failed &&
            onRetry && (
              <button type="button" onClick={onRetry} className="hit-pad font-semibold underline underline-offset-4">
                {s.tryAgain}
              </button>
            )
          }
        />
      ) : (
        <ol>
          {versions.map((v) => {
            const when = whenText(s, v.at, now, locale);
            const Icon = v.by === "you" ? Pencil : MessageCircle;
            const by = fill(v.by === "you" ? s.byYou : v.by === "assistant" ? s.byAssistant : s.byAgent, { when });
            return (
              <li key={v.id} className="flex items-start gap-3 py-3.5 not-last:border-b">
                <span aria-hidden className={`flex size-7 shrink-0 items-center justify-center rounded-full ${v.current ? "bg-good-surface text-good-text" : "bg-muted"}`}>
                  <Icon strokeWidth={1.75} className="size-4" />
                </span>
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <p className="text-body font-semibold">{v.text}</p>
                  {when && <p className="text-detail text-muted-foreground">{by}</p>}
                </div>
                {v.current ? (
                  <Badge tone="good" className="mt-0.5 shrink-0">
                    {s.thisVersion}
                  </Badge>
                ) : (
                  <Button variant="ghost" size="sm" className="-mr-3 shrink-0" aria-label={fill(s.goBackTo, { what: v.text, when })} onClick={() => onGoBack(v, when)}>
                    {s.goBack}
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </Window>
  );
}
