"use client";

// The sort menu of /saved: its own chunk, fetched at the first press (components/use-later.tsx).

import { ArrowUpDown, ChevronDown } from "lucide-react";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import { canReverse, SAVED_SORTS, type SavedOrder } from "@/lib/saved-sort";
import { SORT_BUTTON, type SortWords } from "./sort-button";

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
