"use client";

import dynamic from "next/dynamic";
import { SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";
import { Chip } from "@/components/chip";
import { buttonVariants } from "@/components/ui/button-variants";
import type { FilterMenuProps, MenuKind } from "./filter-menus-body";

export type { FilterMenuProps, MenuKind };

// The menus are their own chunk (PERF-03), fetched when the pointer or the focus reaches a button.
const Menu = dynamic(() => import("./filter-menus-body").then((m) => m.FilterMenu), { ssr: false });
const Sheet = dynamic(() => import("./filter-menus-body").then((m) => m.FilterSheet), { ssr: false });
const prefetch = () => void import("./filter-menus-body").catch(() => {});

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
  const [asked, setAsked] = useState(false);
  const chip = (
    <Chip kind="choose" aria-haspopup="dialog" aria-expanded={false} onPointerEnter={prefetch} onFocus={prefetch} onClick={() => setAsked(true)}>
      {props.s[kind]}
    </Chip>
  );
  // Until the first press a plain button; then the menu brings the same button with it.
  return asked ? <Menu kind={kind} {...props} /> : chip;
}

function PhoneButton(props: FilterMenuProps) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onPointerEnter={prefetch}
        onFocus={prefetch}
        onClick={() => {
          setAsked(true);
          setOpen(true);
        }}
        className={`${buttonVariants({ variant: "secondary", size: "sm" })} lg:hidden`}
      >
        <SlidersHorizontalIcon aria-hidden strokeWidth={1.75} />
        {props.s.allShort}
      </button>
      {asked && <Sheet open={open} onOpenChange={setOpen} {...props} />}
    </>
  );
}
