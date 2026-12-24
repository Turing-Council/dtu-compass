"use client";

import { ChevronDownIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { buttonVariants } from "@/components/ui/button-variants";

export type MenuLink = { href: string; label: string; /** Small and grey at the end of the row. */ end?: string; current: boolean };

const load = () => import("./term-menu-body");
/** Its own chunk, fetched when the pointer or the focus reaches the button (PERF-03). */
const Body = dynamic(load, { ssr: false });
const prefetch = () => void load().catch(() => {});

/**
 * A button that opens a short list of addresses: the years of a course, or the terms of a card. Every choice is a link
 * (`?term=2025-spring`), so it can be shared and the back button works. While the answer is on its way the button has
 * `data-pending`, and what it changes can go pale.
 */
export function TermMenu({ text, aria, title, links, closeLabel, loading, look, align = "start", stay }: { text: string; aria: string; title: string; links: MenuLink[]; closeLabel: string; loading: string; look: "text" | "button"; align?: "start" | "end"; /** The page does not scroll to its top. */ stay?: boolean }) {
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);
  const [pending, start] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const router = useRouter();
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={aria}
        aria-haspopup="menu"
        aria-expanded={open}
        data-pending={pending || undefined}
        onPointerEnter={prefetch}
        onFocus={prefetch}
        // A press outside closes the menu before the click arrives here: without this the click would open it again.
        onPointerDown={() => (wasOpen.current = open)}
        onClick={(e) => {
          if (e.detail > 0 && wasOpen.current) return setOpen(false);
          setWanted(true);
          setOpen(!open);
        }}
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
      {wanted && (
        <Body
          open={open}
          onOpenChange={setOpen}
          button={button}
          title={title}
          links={links}
          closeLabel={closeLabel}
          align={align}
          onChoose={(href) => {
            setOpen(false);
            start(() => router.push(href, { scroll: !stay }));
          }}
        />
      )}
    </>
  );
}
