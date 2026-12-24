"use client";

import { ArrowUpDown } from "lucide-react";
import type { ComponentProps } from "react";
import { Chip } from "@/components/chip";
import { sortName } from "@/lib/search-filters";
import type { SortMenuProps } from "./sort-menu-body";
import { useLater } from "./use-later";

const load = () => import("./sort-menu-body");

/** The button, before and after its menu has come. /saved (`own`) shows arrows on a phone, not the chevron. */
export function SortChip({ s, sort, reversed, own, ...button }: Pick<SortMenuProps, "s" | "sort" | "reversed" | "own"> & Omit<ComponentProps<"button">, "type">) {
  const now = sortName(sort, !!reversed, s.names);
  return (
    <Chip kind="choose" aria-label={`${s.by} ${now}`} className={own ? "max-lg:[&>svg:last-child]:hidden" : ""} {...button}>
      {own && <ArrowUpDown aria-hidden strokeWidth={1.75} className="lg:hidden" />}
      {now}
    </Chip>
  );
}

/** The button that says how a list is sorted, with the menu behind it (SRCH-06). The menu is loaded at the first press (PERF-03). */
export function SortMenu(props: SortMenuProps) {
  const menu = useLater(load);
  if (menu.Part) return <menu.Part {...props} />;
  return (
    <>
      <SortChip s={props.s} sort={props.sort} reversed={props.reversed} own={props.own} aria-haspopup="menu" {...menu.button} />
      {menu.problem}
    </>
  );
}
