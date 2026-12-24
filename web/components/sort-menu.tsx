"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Chip } from "@/components/chip";
import type { SortMenuProps } from "./sort-menu-body";

const Body = dynamic(() => import("./sort-menu-body"), { ssr: false });
const prefetch = () => void import("./sort-menu-body").catch(() => {});

/** The button that says how a list is sorted, with the menu behind it (SRCH-06). The menu is loaded at the first press (PERF-03). */
export function SortMenu(props: SortMenuProps) {
  const [asked, setAsked] = useState(false);
  if (asked) return <Body {...props} />;
  return (
    <Chip kind="choose" aria-haspopup="menu" aria-expanded={false} aria-label={`${props.s.by} ${props.s.names[props.sort][props.reversed ? 1 : 0]}`} onPointerEnter={prefetch} onFocus={prefetch} onClick={() => setAsked(true)}>
      {props.s.names[props.sort][props.reversed ? 1 : 0]}
    </Chip>
  );
}
