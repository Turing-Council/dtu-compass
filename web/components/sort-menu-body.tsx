"use client";

import { Chip } from "@/components/chip";
import { Menu, MenuDivider, MenuGroup, MenuItem } from "@/components/ui/menu";
import type { Dict } from "@/lib/i18n";
import { sortName } from "@/lib/search-filters";
import { type SearchState, sortHref, type SortKey, SORTS } from "@/lib/search-params";

export type SortMenuProps = {
  s: Dict["sorting"];
  closeLabel: string;
  /** "/da" or "". */
  base: string;
  /** What is on. */
  sort: SortKey;
  reversed?: boolean;
  /** The words and filters of the list: they stay. Best match is offered only with words. */
  state?: SearchState;
  /** The list on the page itself takes the new order. Without it every row is a link to /search with that order. */
  onPick?: (key: SortKey, reversed: boolean) => void;
};

/** The ten orders, and a row that turns the chosen one around. */
export default function SortMenuBody({ s, closeLabel, base, sort, reversed = false, state = {}, onPick }: SortMenuProps) {
  const now = sortName(sort, reversed, s.names);
  const go = (key: SortKey, turned: boolean) => (onPick ? { onSelect: () => onPick(key, turned) } : { href: base + sortHref(state, key, turned) });
  return (
    <Menu title={s.by} closeLabel={closeLabel} align="end" defaultOpen trigger={<Chip kind="choose" aria-label={`${s.by} ${now}`}>{now}</Chip>}>
      <MenuGroup label={s.by}>
        {(Object.keys(SORTS) as SortKey[])
          .filter((key) => key !== "relevance" || state.q?.length)
          .map((key) => {
            const on = key === sort;
            return <MenuItem key={key} label={sortName(key, on && reversed, s.names)} detail={key === "best_value" ? s.goodValue : undefined} selected={on} {...go(key, on && reversed)} />;
          })}
      </MenuGroup>
      {SORTS[sort] && (
        <>
          <MenuDivider />
          <MenuItem label={s.reverse} {...go(sort, !reversed)} />
        </>
      )}
    </Menu>
  );
}
