"use client";

import { ArrowRight, Copy, Download, Ellipsis, Pencil, Share, Trash2 } from "lucide-react";
import Link from "next/link";
import { ProgrammeRing } from "@/components/programme-ring";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import { DOTS } from "@/components/course-menu";
import { fill } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import { aboutText, changedText, type Facts, openHash, type PlanRow } from "@/lib/my-plans";
import { capital, ectsText, type S } from "@/lib/plan-text";
import type { Programme } from "@/lib/programme";
import type { WhenWords } from "@/lib/when";

/** What the menu of a plan can do besides opening it. */
export type Deed = "edit" | "copy" | "share" | "download" | "delete";
const icon = { "aria-hidden": true, strokeWidth: 1.75 } as const;

/**
 * One plan of the account: a press anywhere on it opens the plan, the dots open its menu. `facts` missing: still on its
 * way; null: could not load, and the row says what it knows. The name is text a person wrote, shown as text (SEC-06).
 */
export function PlanCard({ row, facts, busy, full, onDeed, s, w, when, now, locale, programmes, closeLabel }: { row: PlanRow; facts?: Facts | null; busy: boolean; full: string | null; onDeed: (deed: Deed) => void; s: Dict["plans"]["client"]; w: S; when: WhenWords; now: Date; locale: "en" | "da"; programmes: Programme[]; closeLabel: string }) {
  const href = `${locale === "da" ? "/da" : ""}/plan${openHash(`acct:${row.id}`)}`;
  const name = row.name || s.untitled;
  const about = `plan-${row.id}-about`;
  const changed = changedText(s, row.changed, now, locale, when);
  return (
    <li id={`plan-${row.id}`} aria-busy={busy || undefined} className={`relative flex items-center gap-2 rounded-xl border bg-card p-4 pr-2 transition-[border-color,box-shadow,opacity] duration-150 hover:border-input hover:shadow-low lg:gap-4 lg:p-5 ${busy ? "opacity-60" : ""}`}>
      {facts ? (
        <ProgrammeRing bare rules={facts.rules} planned={facts.planned} passed={facts.passed} total={facts.total} goal={Math.max(facts.planned, facts.account.plan.ects_target)} s={w} locale={locale} />
      ) : (
        <span aria-hidden className={`size-12 shrink-0 rounded-full lg:size-14 ${facts === null ? "border-6 border-chart-track lg:border-7" : "skeleton"}`} />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="text-card-title">
          <Link prefetch={false} href={href} aria-describedby={about} className="outline-none [overflow-wrap:anywhere] after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:outline-offset-3 focus-visible:after:outline-ring">
            {name}
          </Link>
        </h2>
        <div id={about} className="flex flex-col gap-1 text-detail text-muted-foreground">
          {facts !== null && <p className="text-pretty">{facts ? aboutText(s, w, facts, programmes, now, locale) : <span aria-hidden className="skeleton my-0.75 block h-3.5 w-60 max-w-full rounded-sm" />}</p>}
          <p>
            {facts ? (
              <>
                <b className="font-semibold text-foreground tabular-nums">{ectsText(facts.planned, locale)}</b> {facts.total === null ? s.ects : fill(s.ofTotal, { total: facts.total })}, {changed}
              </>
            ) : (
              capital(changed)
            )}
          </p>
        </div>
      </div>
      <div className="relative z-10 flex shrink-0">
        <Menu
          title={name}
          closeLabel={closeLabel}
          align="end"
          trigger={
            <button type="button" data-dots aria-label={fill(s.more, { name })} className={DOTS}>
              <Ellipsis {...icon} className="size-5" />
            </button>
          }
        >
          <MenuItem icon={<ArrowRight {...icon} />} label={s.open} href={href} />
          <MenuItem icon={<Pencil {...icon} />} label={w.editTitle} onSelect={() => onDeed("edit")} />
          <MenuItem icon={<Copy {...icon} />} label={w.makeCopy} detail={full ?? undefined} disabled={!!full} onSelect={() => onDeed("copy")} />
          <MenuItem icon={<Share {...icon} />} label={s.share} onSelect={() => onDeed("share")} />
          <MenuItem icon={<Download {...icon} />} label={w.download} onSelect={() => onDeed("download")} />
          <MenuDivider />
          <MenuItem icon={<Trash2 {...icon} />} label={w.deleteThis} danger onSelect={() => onDeed("delete")} />
        </Menu>
      </div>
    </li>
  );
}
