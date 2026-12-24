"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { tabOfHash } from "@/lib/course-path";
import { pressedFor, useFocusAfter } from "./focus-after";

export type TabLink = { key: string; href: string; text: string; short: string; current: boolean };

/** While the tab is on its way: the page's body goes grey (course-page.tsx looks for this mark), and it is said once. */
function Pending({ loading }: { loading: string }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <span data-tab-pending="" role="status" className="sr-only">
      {loading}
    </span>
  ) : null;
}

/**
 * The four parts of a course page. Each is a page with its own address, so these are links and no tab list. On a narrow
 * phone the row scrolls sideways, and the part you are on is in view.
 */
export function CourseTabs({ label, tabs, loading }: { label: string; tabs: TabLink[]; loading: string }) {
  const row = useRef<HTMLElement>(null);
  const open = useRef<HTMLAnchorElement>(null);
  const now = tabs.find((t) => t.current);
  const here = now?.key;
  useFocusAfter(now && `tab ${now.href}`, open);
  useEffect(() => {
    const box = row.current;
    const link = box?.querySelector<HTMLElement>("[aria-current]");
    if (box && link) box.scrollLeft = link.offsetLeft - (box.clientWidth - link.offsetWidth) / 2;
  }, [here]);
  // Old links: /course/02105#evaluations was a place on one long page, and is a tab now. The server never sees a "#".
  const router = useRouter();
  useEffect(() => {
    const to = here === "overview" ? tabs.find((t) => t.key === tabOfHash(location.hash))?.href : undefined;
    if (to) router.replace(to);
  }, [here, router, tabs]);
  return (
    <nav ref={row} aria-label={label} className="relative -mx-(--gutter) flex gap-5 overflow-x-auto px-(--gutter) scrollbar-none lg:gap-7">
      {tabs.map((t) => (
        <Link
          key={t.key}
          prefetch={false}
          href={t.href}
          ref={t.current ? open : undefined}
          onNavigate={() => !t.current && pressedFor(`tab ${t.href}`)}
          aria-current={t.current ? "page" : undefined}
          className="inline-flex min-h-11 shrink-0 items-center border-b-3 border-transparent pt-3 pb-2.25 text-body font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-md focus-visible:-outline-offset-2 aria-[current]:border-primary aria-[current]:font-semibold aria-[current]:text-link"
        >
          <span className="lg:hidden">{t.short}</span>
          <span className="max-lg:hidden">{t.text}</span>
          <Pending loading={loading} />
        </Link>
      ))}
    </nav>
  );
}
