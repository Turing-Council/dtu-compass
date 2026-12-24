"use client";

import { Chip } from "@/components/chip";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import type { Dict } from "@/lib/i18n";
import type { SearchState } from "@/lib/search-params";
import { canReverse, SORT_MENU, sortHref } from "@/lib/sorting";

export type SortMenuProps = {
  s: Dict["sorting"];
  closeLabel: string;
  /** "/da" or "". */
  base: string;
  /** What is on. */
  sort: string;
  reversed?: boolean;
  /** The words and filters of the list: they stay. Best match is offered only with words. */
  state?: SearchState;
};

/** Every row is a link to /search with that order. */
export default function SortMenuBody({ s, closeLabel, base, sort, reversed = false, state = {} }: SortMenuProps) {
  const now = s.names[sort][reversed ? 1 : 0];
  return (
    <Menu title={s.by} closeLabel={closeLabel} align="end" defaultOpen trigger={<Chip kind="choose" aria-label={`${s.by} ${now}`}>{now}</Chip>}>
      <div aria-hidden className="px-2.5 py-1.5 text-small font-semibold text-muted-foreground max-lg:hidden">
        {s.by}
      </div>
      {SORT_MENU.filter(([key]) => key !== "relevance" || state.q?.length).map(([key]) => {
        const on = key === sort;
        return <MenuItem key={key} label={s.names[key][on && reversed ? 1 : 0]} detail={key === "best_value" ? s.goodValue : undefined} selected={on} href={base + sortHref(state, key, on && reversed)} />;
      })}
      {canReverse(sort) && (
        <>
          <MenuDivider />
          <MenuItem label={s.reverse} href={base + sortHref(state, sort, !reversed)} />
        </>
      )}
    </Menu>
  );
}
