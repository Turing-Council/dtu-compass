"use client";

import { type ComponentType, useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import { Banner } from "@/components/banner";
import { useErrorLang } from "@/components/error-message";
import { savesData, whenIdle } from "@/lib/when-idle";

/**
 * A menu or window in a file of its own (PERF-03), and the button that opens it. The file is fetched when the pointer or the
 * focus reaches the button, or with `early` as soon as the page is idle: then it opens at once, also without a connection.
 *
 * Not `next/dynamic`, because there a file that does not come (no connection, or a new version of the site since the page was
 * loaded) takes the whole page down to "Something went wrong". Here the page stays, `problem` says it, and the next press
 * tries again.
 *
 *     const load = () => import("./sort-menu-body"); // outside the component
 *     const menu = useLater(load);
 *     <button {...menu.button}>…</button>
 *     {menu.Part && <menu.Part open={menu.open} onOpenChange={menu.setOpen} />}
 *     {menu.problem}
 */
export function useLater<P>(load: () => Promise<{ default: ComponentType<P> }>, { early = false }: { early?: boolean } = {}) {
  const path = usePathname();
  const [part, setPart] = useState<{ is: ComponentType<P> } | null>(null);
  const [failed, setFailed] = useState(false);
  // Drawn from the first opening on, so that it can also close in its own time.
  const [asked, setAsked] = useState(false);
  // The page it was opened on: going elsewhere closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const wasOpen = useRef(false);
  const from = useRef<Element | null>(null);
  // Only a press is told that the file did not come. A pointer or the focus passing by is not: closing the message puts the
  // focus back on the button, and the message would be there again.
  const pressed = useRef(false);

  const bring = useCallback(
    () =>
      void load().then(
        (file) => {
          pressed.current = false;
          setPart({ is: file.default });
          setFailed(false);
        },
        () => {
          if (!pressed.current) return;
          pressed.current = false;
          setFailed(true);
          setOpenOn(null);
        },
      ),
    [load],
  );
  useEffect(() => (early && !savesData() ? whenIdle(bring) : undefined), [early, bring]);

  const setOpen = (next: boolean) => {
    if (next) {
      from.current = document.activeElement;
      setAsked(true);
      setFailed(false);
      pressed.current = !part;
      if (!part) bring();
    }
    setOpenOn(next ? path : null);
  };
  /** For a button with a press of its own. */
  const soon = { onPointerEnter: bring, onFocus: bring };
  return {
    Part: asked && part ? part.is : null,
    open,
    setOpen,
    soon,
    button: {
      ...soon,
      "aria-expanded": open,
      // A press outside closes it before the click arrives here: without this the click would open it again.
      onPointerDown: () => void (wasOpen.current = open),
      onClick: (e: { detail: number }) => setOpen(!(open || (e.detail > 0 && wasOpen.current))),
    },
    problem: asked && failed && (
      <DidNotLoad
        onClose={() => {
          setFailed(false);
          if (from.current instanceof HTMLElement) from.current.focus();
        }}
      />
    ),
  };
}

// Here and not in lib/i18n.ts, as in error-message.tsx: a button should not have to bring words for something this rare.
const TEXT = {
  en: { title: "This could not load", text: "Check your connection, or reload the page.", reload: "Reload the page", close: "Close" },
  da: { title: "Det kunne ikke indlæses", text: "Tjek din forbindelse, eller genindlæs siden.", reload: "Genindlæs siden", close: "Luk" },
};

function DidNotLoad({ onClose }: { onClose: () => void }) {
  const t = TEXT[useErrorLang()];
  // On <body>: inside a card or a bar that moves, `fixed` would mean that box and not the window.
  return createPortal(
    <Banner
      tone="problem"
      role="alert"
      title={t.title}
      action={
        <a href="" className="font-semibold underline underline-offset-2">
          {t.reload}
        </a>
      }
      onClose={onClose}
      closeLabel={t.close}
      className="fixed inset-x-(--gutter) top-[calc(var(--header-height)+0.5rem)] z-60 shadow-high lg:left-auto lg:max-w-130"
    >
      {t.text}
    </Banner>,
    document.body,
  );
}
