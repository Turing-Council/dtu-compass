"use client";

import { ChevronDownIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";
import { useLater } from "@/components/use-later";
import { buttonVariants } from "@/components/ui/button-variants";
import { pressedFor, useFocusAfter } from "./focus-after";

export type MenuLink = { href: string; label: string; /** Small and grey at the end of the row. */ end?: string; current: boolean };

const load = () => import("./term-menu-body");

/**
 * A button that opens a short list of addresses: the years of a course, or the terms of a card. Every choice is a link
 * (`?term=2025-spring`), so it can be shared and the back button works. While the answer is on its way the button has
 * `data-pending`, and what it changes can go pale.
 */
export function TermMenu({ text, aria, title, links, closeLabel, loading, look, align = "start", stay }: { text: string; aria: string; title: string; links: MenuLink[]; closeLabel: string; loading: string; look: "text" | "button"; align?: "start" | "end"; /** The page does not scroll to its top. */ stay?: boolean }) {
  const menu = useLater(load);
  const [pending, start] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const now = links.find((l) => l.current);
  useFocusAfter(now && `${title} ${now.href}`, button);
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={aria}
        aria-haspopup="menu"
        {...menu.button}
        data-pending={pending || undefined}
        className={
          look === "text"
            ? "hit-pad inline-flex items-center gap-1 rounded-xs text-detail font-semibold text-link tabular-nums underline-offset-4 hover:underline"
            : `${buttonVariants({ variant: "secondary", size: "sm" })} h-10! px-3.5! max-lg:h-11!`
        }
      >
        {text}
        <ChevronDownIcon aria-hidden strokeWidth={1.75} className="size-4" />
      </button>
      <span role="status" className="sr-only">
        {pending ? loading : ""}
      </span>
      {menu.Part && (
        <menu.Part
          open={menu.open}
          onOpenChange={menu.setOpen}
          button={button}
          title={title}
          links={links}
          closeLabel={closeLabel}
          align={align}
          onChoose={(href) => {
            menu.setOpen(false);
            if (href !== now?.href) pressedFor(`${title} ${href}`);
            start(() => router.push(href, { scroll: !stay }));
          }}
        />
      )}
      {menu.problem}
    </>
  );
}
