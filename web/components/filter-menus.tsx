"use client";

import { SlidersHorizontalIcon } from "lucide-react";
import { Chip } from "@/components/chip";
import { buttonVariants } from "@/components/ui/button-variants";
import type { FilterMenuProps, MenuKind } from "./filter-menus-body";
import { useLater } from "./use-later";

export type { FilterMenuProps, MenuKind };

const loadMenu = () => import("./filter-menus-body").then((m) => ({ default: m.FilterMenu }));
const loadSheet = () => import("./filter-menus-body").then((m) => ({ default: m.FilterSheet }));

/**
 * The four quick filters over a list of courses, each with its menu, and "All filters" (SRCH-02). A menu says how many
 * courses are left while you choose, and its red button opens /search with the choice in the address. Below 1024 px one
 * button opens a sheet with all four.
 */
export function FilterMenus(props: FilterMenuProps) {
  const { s, base } = props;
  return (
    <>
      <div className="hidden flex-wrap items-center gap-1.5 lg:flex min-[85rem]:gap-2">
        {(["term", "level", "time", "workload"] as const).map((kind) => (
          <FilterChip key={kind} kind={kind} {...props} />
        ))}
        <a href={`${base}/search`} className={buttonVariants({ variant: "secondary" })}>
          <SlidersHorizontalIcon aria-hidden strokeWidth={1.75} />
          {s.all}
        </a>
      </div>
      <PhoneButton {...props} />
    </>
  );
}

function FilterChip({ kind, ...props }: FilterMenuProps & { kind: MenuKind }) {
  const menu = useLater(loadMenu);
  // Until the first press a plain button; then the menu brings the same button with it.
  if (menu.Part) return <menu.Part kind={kind} {...props} />;
  return (
    <>
      <Chip kind="choose" aria-haspopup="dialog" {...menu.button}>
        {props.s[kind]}
      </Chip>
      {menu.problem}
    </>
  );
}

function PhoneButton(props: FilterMenuProps) {
  const sheet = useLater(loadSheet);
  return (
    <>
      <button type="button" aria-haspopup="dialog" {...sheet.button} className={`${buttonVariants({ variant: "secondary", size: "sm" })} lg:hidden`}>
        <SlidersHorizontalIcon aria-hidden strokeWidth={1.75} />
        {props.s.allShort}
      </button>
      {sheet.Part && <sheet.Part open={sheet.open} onOpenChange={sheet.setOpen} {...props} />}
      {sheet.problem}
    </>
  );
}
