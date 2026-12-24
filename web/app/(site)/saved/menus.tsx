"use client";

// The two menus of /saved: their own chunk, fetched at the first press (components/use-later.tsx). A card's menu is not
// the one on Home (components/course-menu.tsx): here Compare fills the tray and removing can be undone.

import { ArrowLeftRight, ArrowUpDown, Bookmark, Check, ChevronDown, Ellipsis, ExternalLink, Flag, Plus, ThumbsUp } from "lucide-react";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import { fill } from "@/lib/format";
import { canReverse, SAVED_SORTS, type SavedOrder } from "@/lib/saved-sort";
import { type CardCourse, DOTS, useCards } from "./card-actions";
import { SORT_BUTTON, type SortWords } from "./sort-button";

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

export function SortMenu({ words, closeLabel, order, onSort }: { words: SortWords; closeLabel: string; order: SavedOrder; onSort: (order: SavedOrder) => void }) {
  const current = words.names[order.sort][order.reversed ? 1 : 0];
  return (
    <Menu
      title={words.by}
      closeLabel={closeLabel}
      align="end"
      defaultOpen
      trigger={
        <button type="button" aria-label={`${words.by}: ${current}`} className={SORT_BUTTON}>
          <ArrowUpDown aria-hidden strokeWidth={1.75} className="size-4! lg:hidden" />
          {current}
          <ChevronDown aria-hidden strokeWidth={1.75} className="size-4! max-lg:hidden" />
        </button>
      }
    >
      {SAVED_SORTS.map((key) => {
        const on = key === order.sort;
        return <MenuItem key={key} label={on ? current : words.names[key][0]} detail={key === "best_value" ? words.goodValue : undefined} selected={on} onSelect={() => onSort({ sort: key, reversed: false })} />;
      })}
      {canReverse(order.sort) && (
        <>
          <MenuDivider />
          <MenuItem label={words.reverse} onSelect={() => onSort({ sort: order.sort, reversed: !order.reversed })} />
        </>
      )}
    </Menu>
  );
}
