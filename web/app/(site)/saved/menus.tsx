"use client";

// The two menus of /saved: their own chunk, fetched after the page is there (components/compare/later.tsx).

import { ArrowLeftRight, Bookmark, Check, ExternalLink, Flag, Plus, ThumbsUp } from "lucide-react";
import type { ReactElement } from "react";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import type { Dict } from "@/lib/i18n";
import { canReverse, SAVED_SORTS, type SavedOrder } from "@/lib/saved-sort";
import { type CardCourse, useCards } from "./card-actions";

type Opening = { trigger: ReactElement; defaultOpen: boolean };

export function CardMenu({ code, title, periods, stopped, official, trigger, defaultOpen }: CardCourse & Opening) {
  const { s, prefix, tray, plan, onRemoved, onCompare, onAddToPlan } = useCards();
  const m = s.menu;
  const icon = { "aria-hidden": true, strokeWidth: 1.75 } as const;
  const chosen = tray.includes(code);
  return (
    <Menu title={title} closeLabel={s.close} align="end" trigger={trigger} defaultOpen={defaultOpen}>
      {plan.has(code) ? (
        <MenuItem icon={<Check {...icon} />} label={m.inPlan} href={`${prefix}/plan`} />
      ) : (
        !stopped && <MenuItem icon={<Plus {...icon} />} label={m.addToPlan} onSelect={() => onAddToPlan({ code, periods })} />
      )}
      <MenuItem icon={<ArrowLeftRight {...icon} />} label={chosen ? m.chosen : m.compare} selected={chosen || undefined} onSelect={() => onCompare(code)} />
      <MenuItem icon={<Bookmark {...icon} />} label={m.remove} onSelect={() => onRemoved(code)} />
      <MenuItem icon={<ThumbsUp {...icon} />} label={m.more} href={`${prefix}/search?like=${code}`} />
      <MenuDivider />
      {official && <MenuItem icon={<ExternalLink {...icon} />} label={m.official} href={official} />}
      <MenuItem icon={<Flag {...icon} />} label={m.report} href={`${prefix}/course/${code}#report`} />
    </Menu>
  );
}

export function SortMenu({ s, order, onSort, trigger, defaultOpen }: { s: Dict["savedPage"]; order: SavedOrder; onSort: (order: SavedOrder) => void } & Opening) {
  const current = s.sorts[order.sort][order.reversed ? 1 : 0];
  return (
    <Menu title={s.sortBy} closeLabel={s.close} align="end" trigger={trigger} defaultOpen={defaultOpen}>
      {SAVED_SORTS.map((key) => {
        const on = key === order.sort;
        return <MenuItem key={key} label={on ? current : s.sorts[key][0]} detail={key === "best_value" ? s.bestValue : undefined} selected={on} onSelect={() => onSort({ sort: key, reversed: false })} />;
      })}
      {canReverse(order.sort) && (
        <>
          <MenuDivider />
          <MenuItem label={s.reverse} onSelect={() => onSort({ sort: order.sort, reversed: !order.reversed })} />
        </>
      )}
    </Menu>
  );
}
