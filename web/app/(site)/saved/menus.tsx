"use client";

// The "…" menu of a card on /saved: its own chunk, fetched at the first press (components/use-later.tsx). It is not the
// one on Home (components/course-menu.tsx): here Compare fills the bar and removing can be undone.

import { ArrowLeftRight, Bookmark, Check, Ellipsis, ExternalLink, Flag, Plus, ThumbsUp } from "lucide-react";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import { fill } from "@/lib/format";
import { type CardCourse, DOTS, useCards } from "./card-actions";

export function CardMenu({ code, title, periods, stopped, official }: CardCourse) {
  const { s, words, prefix, tray, plan, onRemoved, onCompare, onAddToPlan } = useCards();
  const m = s.menu;
  const icon = { "aria-hidden": true, strokeWidth: 1.75 } as const;
  const chosen = tray.includes(code);
  return (
    <Menu
      title={title}
      closeLabel={s.close}
      align="end"
      defaultOpen
      trigger={
        <button type="button" aria-label={fill(words.open, { code })} className={DOTS}>
          <Ellipsis {...icon} />
        </button>
      }
    >
      {plan.has(code) ? (
        <MenuItem icon={<Check {...icon} />} label={m.inPlan} href={`${prefix}/plan`} />
      ) : (
        !stopped && <MenuItem icon={<Plus {...icon} />} label={words.plan} onSelect={() => onAddToPlan({ code, periods })} />
      )}
      <MenuItem icon={<ArrowLeftRight {...icon} />} label={chosen ? m.chosen : words.compare} selected={chosen || undefined} onSelect={() => onCompare(code)} />
      <MenuItem icon={<Bookmark {...icon} />} label={m.remove} onSelect={() => onRemoved(code)} />
      <MenuItem icon={<ThumbsUp {...icon} />} label={words.like} href={`${prefix}/search?like=${code}`} />
      <MenuDivider />
      {official && (
        <MenuItem
          icon={<ExternalLink {...icon} />}
          label={
            <>
              {words.official}
              <span className="sr-only"> ({words.newTab})</span>
            </>
          }
          href={official}
          newTab
        />
      )}
      <MenuItem icon={<Flag {...icon} />} label={words.report} href={`${prefix}/course/${code}#report`} />
    </Menu>
  );
}
