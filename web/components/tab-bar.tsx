"use client";

import { usePathname } from "next/navigation";
import { BookmarkIcon, CalendarIcon, SearchIcon } from "lucide-react";
import { SECTION_PATH, sectionOf, TAB_SECTIONS } from "@/lib/nav";

const ICONS = { courses: SearchIcon, plan: CalendarIcon, saved: BookmarkIcon };

/**
 * Phones and tablets: the three places of the site at the bottom of the window. Its height is `--tab-bar` (globals.css);
 * what else is fixed to the bottom stands on it. It steps aside on a page with an action of its own there (`data-page-bar`).
 */
export function TabBar({ label, names, prefix }: { label: string; names: Record<(typeof TAB_SECTIONS)[number], string>; prefix: string }) {
  const here = sectionOf(usePathname() || "/");
  return (
    <nav data-tab-bar="" aria-label={label} className="fixed inset-x-0 bottom-0 z-30 h-(--tab-bar) border-t bg-card px-4 pt-2 lg:hidden">
      <ul className="mx-auto grid max-w-content grid-cols-3">
        {TAB_SECTIONS.map((section) => {
          const Icon = ICONS[section];
          return (
            <li key={section}>
              <a
                href={prefix + SECTION_PATH[section]}
                aria-current={section === here ? "page" : undefined}
                className="flex h-11 flex-col items-center justify-center gap-1 rounded-md text-tiny text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-link"
              >
                <Icon aria-hidden strokeWidth={1.75} className="size-6" />
                {names[section]}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
