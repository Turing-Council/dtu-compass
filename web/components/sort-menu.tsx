"use client";

import { Chip } from "@/components/chip";
import type { SortMenuProps } from "./sort-menu-body";
import { useLater } from "./use-later";

const load = () => import("./sort-menu-body");

/** The button that says how a list is sorted, with the menu behind it (SRCH-06). The menu is loaded at the first press (PERF-03). */
export function SortMenu(props: SortMenuProps) {
  const menu = useLater(load);
  if (menu.Part) return <menu.Part {...props} />;
  return (
    <>
      <Chip kind="choose" aria-haspopup="menu" aria-label={`${props.s.by} ${props.s.names[props.sort][props.reversed ? 1 : 0]}`} {...menu.button}>
        {props.s.names[props.sort][props.reversed ? 1 : 0]}
      </Chip>
      {menu.problem}
    </>
  );
}
