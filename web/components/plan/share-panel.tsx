"use client";

import { Check, Download, Link2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { Banner } from "@/components/banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/switch-row";
import { forLink, type Plan } from "@/lib/plan";
import type { S } from "@/lib/plan-text";
import { PanelWindow, type WindowProps } from "./panel-window";
import { downloadPlan } from "./use-share";
import { useShareLink } from "./use-share-link";

export type SharePanelProps = WindowProps & {
  /** t.plan.windows */
  s: S;
  plan: Plan;
  /** "" or "/da" */
  prefix: string;
  /** The button that opened it: the panel hangs there on a wide screen. */
  anchor?: () => Element | null;
};

/**
 * "Share this plan" (SHR-01): what someone with the link sees, before there is a link. Status and grades are not in it
 * unless the owner switches them on. Closing the panel forgets both switches.
 */
export function SharePanel({ s, anchor, ...props }: SharePanelProps) {
  const { open, onOpenChange, finalFocus } = props;
  return (
    <PanelWindow open={open} onOpenChange={onOpenChange} finalFocus={finalFocus} anchor={anchor} title={s.shareTitle} closeLabel={s.close}>
      <Share s={s} plan={props.plan} prefix={props.prefix} />
    </PanelWindow>
  );
}

function Share({ s, plan, prefix }: Pick<SharePanelProps, "s" | "plan" | "prefix">) {
  const { choices, change, link, busy, renewing, make, copy, copied, field } = useShareLink(plan, prefix);
  const url = link && "url" in link ? link.url : null;
  const failed = link && "failed" in link ? link.failed : null;
  // The button that was pressed goes away with the answer: the focus goes on to the next one.
  const next = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  const press = () => {
    pressed.current = true;
    make();
  };
  useEffect(() => {
    if (!link || !pressed.current) return;
    pressed.current = false;
    next.current?.focus();
  }, [link]);
  // The file holds what the link would: here it may be meant for someone else.
  const download = (
    <Button variant={failed === "too-big" ? "default" : "secondary"} className="flex-1" icon={failed === "too-big" ? <Download aria-hidden strokeWidth={1.75} /> : undefined} onClick={() => downloadPlan(forLink(plan, choices))}>
      {s.download}
    </Button>
  );
  return (
    <>
      <p className="text-detail text-muted-foreground">{s.shareText}</p>
      <div className="flex flex-col lg:gap-2.5">
        <SwitchRow label={s.shareStatus} checked={choices.status} onCheckedChange={(on) => change("status", on)} />
        <SwitchRow label={s.shareGrades} checked={choices.grades} onCheckedChange={(on) => change("grades", on)} />
      </div>
      {failed ? (
        <>
          <Banner tone="problem" role="alert" title={s.linkFailed}>
            {failed === "too-big" ? s.linkTooBig : s.linkFailedText}
          </Banner>
          <div className="flex gap-2">
            {failed === "again" && (
              <Button ref={next} className="flex-1" loading={busy} onClick={press}>
                {s.tryAgain}
              </Button>
            )}
            {download}
          </div>
        </>
      ) : url || renewing ? (
        <>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Link2 aria-hidden strokeWidth={1.75} className="pointer-events-none absolute top-0 left-3 h-(--control-md) w-4 text-muted-foreground" />
              <Input ref={field} readOnly aria-label={s.linkField} value={url ?? ""} placeholder={s.makingLink} onFocus={(e) => e.target.select()} className="truncate pl-9 text-detail max-lg:text-control" />
            </div>
            <Button ref={next} loading={renewing} variant={copied ? "secondary" : "default"} icon={copied ? <Check aria-hidden strokeWidth={1.75} /> : undefined} onClick={() => void copy()}>
              {copied ? s.copied : s.copy}
            </Button>
          </div>
          <p className="text-detail text-muted-foreground">{s.linkNote}</p>
        </>
      ) : (
        <Button className="w-full" loading={busy} icon={<Link2 aria-hidden strokeWidth={1.75} />} onClick={press}>
          {busy ? s.makingLink : s.makeLink}
        </Button>
      )}
      <p role="status" className="sr-only">
        {copied ? s.linkCopied : url ? s.linkReady : ""}
      </p>
    </>
  );
}
