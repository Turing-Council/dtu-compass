"use client";

import { Menu, MenuDivider, MenuGroup, MenuItem } from "@/components/ui/menu";
import type { Dict } from "@/lib/i18n";
import { sortName } from "@/lib/search-filters";
import { type SearchState, sortHref, type SortKey, SORTS } from "@/lib/search-params";
import { SortChip } from "./sort-menu";

/** An order of the server's, or the saved list's own. */
export type Order = SortKey | "saved";

export type SortMenuProps = {
  s: Dict["sorting"];
  closeLabel: string;
  /** "/da" or "". */
  base: string;
  reversed?: boolean;
  /** The words and filters of the list: they stay. Best match is offered only with words. */
  state?: SearchState;
} & (
  | {
      /** What is on. */
      sort: SortKey;
      own?: undefined;
      /** The list on the page itself takes the new order. Without it every row is a link to /search with that order. */
      onPick?: (key: SortKey, reversed: boolean) => void;
    }
  // /saved: its own order, "Last saved" (`s.names.saved`), is the first row, and every row acts on the page.
  | { sort: Order; own: "saved"; onPick: (key: Order, reversed: boolean) => void }
);

/** The ten orders, and a row that turns the chosen one around. */
export default function SortMenuBody({ s, closeLabel, base, sort, reversed = false, state = {}, own, onPick }: SortMenuProps) {
  const pick = onPick as ((key: Order, reversed: boolean) => void) | undefined;
  // Without `pick` there is no own order, so every key is one of the server's.
  const go = (key: Order, turned: boolean) => (pick ? { onSelect: () => pick(key, turned) } : { href: base + sortHref(state, key as SortKey, turned) });
  const keys: Order[] = [...(own ? [own] : []), ...(Object.keys(SORTS) as SortKey[]).filter((key) => key !== "relevance" || state.q?.length)];
  return (
    <Menu title={s.by} closeLabel={closeLabel} align="end" defaultOpen trigger={<SortChip s={s} sort={sort} reversed={reversed} own={own} />}>
      <MenuGroup label={s.by}>
        {keys.map((key) => {
          const on = key === sort;
          return <MenuItem key={key} label={sortName(key, on && reversed, s.names)} detail={key === "best_value" ? s.goodValue : undefined} selected={on} {...go(key, on && reversed)} />;
        })}
      </MenuGroup>
      {(sort === "saved" || SORTS[sort]) && (
        <>
          <MenuDivider />
          <MenuItem label={s.reverse} {...go(sort, !reversed)} />
        </>
      )}
    </Menu>
  );
}
