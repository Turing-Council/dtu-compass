"use client";

import type { ReactElement } from "react";
import { Menu, MenuDivider, MenuGroup, MenuItem } from "@/components/ui/menu";
import { changed, sortName } from "@/lib/search-filters";
import { sortChange, type SortKey, sortOf, SORTS } from "@/lib/search-params";
import { useLive } from "./live";

/** The orders of the list (SRCH-08). "Best match" is only there for words; the last row turns the order around. */
export function SortMenu({ trigger }: { trigger: ReactElement }) {
  const { s, view, change } = useLive();
  const now = sortOf(view);
  return (
    <Menu defaultOpen align="end" title={s.sortBy} closeLabel={s.close} trigger={trigger}>
      <MenuGroup label={s.sortBy}>
        {(Object.keys(SORTS) as SortKey[])
          .filter((key) => key !== "relevance" || view.q)
          .map((key) => (
            <MenuItem
              key={key}
              label={sortName(key, key === now.key && now.reversed, s.sorts)}
              detail={key === "best_value" ? s.bestValueDetail : undefined}
              selected={key === now.key}
              onSelect={() => change((state) => changed(state, sortChange(state, key, key === now.key && now.reversed)))}
            />
          ))}
      </MenuGroup>
      {SORTS[now.key] && (
        <>
          <MenuDivider />
          <MenuItem label={s.reverse} onSelect={() => change((state) => changed(state, sortChange(state, now.key, !now.reversed)))} />
        </>
      )}
    </Menu>
  );
}
