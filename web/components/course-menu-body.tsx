"use client";

import { ArrowLeftRightIcon, ArrowUpRightIcon, BookmarkIcon, EllipsisIcon, FlagIcon, PlusIcon, ThumbsUpIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import { useSaved } from "@/components/use-saved";
import { addCompare, readTray } from "@/lib/compare";
import { BASKET_KEY, withBasketCode } from "@/lib/explore";
import { fill } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import { setSavedHere } from "@/lib/saved";
import { DOTS } from "./course-menu";

export type CourseMenuProps = {
  code: string;
  title: string;
  /** The course on kurser.dtu.dk. */
  official: string;
  s: Dict["courseMenu"];
  closeLabel: string;
  /** "/da" or "". */
  base: string;
};

const TRAY_KEY = "compare";
const tray = () => {
  try {
    return localStorage.getItem(TRAY_KEY);
  } catch {
    return null; // storage blocked
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // the link has the code too
  }
};
const never = () => () => {};
const icon = { "aria-hidden": true, strokeWidth: 1.75 } as const;

export default function CourseMenuBody({ code, title, official, s, closeLabel, base }: CourseMenuProps) {
  const saved = useSaved().includes(code);
  // Read again at every opening: the menu's rows are drawn then.
  const list = readTray(useSyncExternalStore(never, tray, () => null));
  const { codes, full } = addCompare(list, code);
  const [, again] = useState(0);
  const page = `${base}/course/${code}`;
  return (
    <Menu
      title={title}
      closeLabel={closeLabel}
      align="end"
      defaultOpen
      trigger={
        <button type="button" aria-label={fill(s.open, { code })} onPointerDown={() => again((n) => n + 1)} className={DOTS}>
          <EllipsisIcon {...icon} className="size-5" />
        </button>
      }
    >
      <MenuItem icon={<PlusIcon {...icon} />} label={s.plan} href={page} />
      <MenuItem
        icon={<ArrowLeftRightIcon {...icon} />}
        label={s.compare}
        detail={full ? s.full : undefined}
        disabled={full}
        href={`${base}/compare?${codes.map((c) => `c=${c}`).join("&")}`}
        onSelect={() => store(TRAY_KEY, JSON.stringify(codes))}
      />
      <MenuItem icon={<BookmarkIcon {...icon} fill={saved ? "currentColor" : "none"} />} label={saved ? s.unsave : s.save} onSelect={() => setSavedHere(code, !saved)} />
      <MenuItem
        icon={<ThumbsUpIcon {...icon} />}
        label={s.like}
        href={`${base}/search?like=${code}`}
        onSelect={() => {
          let raw: string | null = null;
          try {
            raw = localStorage.getItem(BASKET_KEY);
          } catch {}
          const next = withBasketCode(raw, code);
          if (next) store(BASKET_KEY, next);
        }}
      />
      <MenuDivider />
      <MenuItem icon={<ArrowUpRightIcon {...icon} />} label={<>{s.official}<span className="sr-only"> ({s.newTab})</span></>} onSelect={() => window.open(official, "_blank", "noopener")} />
      <MenuItem icon={<FlagIcon {...icon} />} label={s.report} href={page} />
    </Menu>
  );
}
