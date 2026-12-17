"use client";

import dynamic from "next/dynamic";
import { type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { MenuIcon, SearchIcon, XIcon } from "lucide-react";
import { IconSwap } from "@/components/motion/icon-swap";
import { rubberBand } from "@/components/motion/math";
import type { PaletteOrigin, PaletteStrings } from "./command-palette";

const unprefixed = (path: string) => path.replace(/^\/da(?=\/|$)/, "") || "/";

/**
 * Header nav with an underline under the current section (aria-current, so not colour alone). A client component
 * only because layouts persist across soft navigation, so the current path has to come from the router.
 * Below lg: a column in the HeaderMenu panel. The padding cancelled by a negative margin leaves room for the focus ring.
 */
export function HeaderNav({ label, items }: { label: string; items: { href: string; text: string }[] }) {
  const path = unprefixed(usePathname() || "/");
  return (
    <nav aria-label={label} className="-m-1.5 flex gap-6 p-1.5 max-lg:flex-col max-lg:gap-1">
      {items.map(({ href, text }) => {
        const base = unprefixed(href);
        const current = path === base || path.startsWith(`${base}/`);
        return (
          <a
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className="relative inline-flex min-h-8 shrink-0 max-lg:min-h-11 max-lg:self-start items-center text-caption text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:text-foreground"
          >
            {text}
            {/* A real element, not ::after, so the current one can carry the view-transition name: the underline glides
                to the new section across the (hard) navigation (docs/design/view-transitions.md). */}
            {current && <span aria-hidden className="vt-nav-current absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-foreground" />}
          </a>
        );
      })}
    </nav>
  );
}

/**
 * Below lg (phones, tablets, 200 % zoom): `menu` (the nav, language and theme) folds behind a burger button placed after `controls`, and
 * opens as a panel under the header over a scrim; Escape, a tap outside (the scrim is the big target), a drag up on the
 * panel or a soft navigation closes it. From lg up the button is gone and the panel is `display: contents`, so its
 * children sit in the header row as before.
 * Motion: a pointer open pops in from the burger's corner (150 ms); a keyboard open and every close are instant.
 */
export function HeaderMenu({ label, menu, controls }: { label: string; menu: ReactNode; controls: ReactNode }) {
  const path = usePathname();
  // The path it was opened on: navigating elsewhere closes it without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [animate, setAnimate] = useState(false);
  const open = openOn === path;
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenOn(null);
      button.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) setOpenOn(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  // Drag up to dismiss (touch, guidelines §2.9): the panel follows the finger up, resists past its resting edge
  // (rubber band), and closes once pulled up 48 px or flicked; otherwise it springs back.
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const dragged = useRef(false);
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType === "mouse" || !open) return;
    drag.current = { y: e.clientY, t: e.timeStamp, dy: 0 };
    dragged.current = false;
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    const el = panel.current;
    if (!d || !el) return;
    d.dy = e.clientY - d.y;
    if (Math.abs(d.dy) > 6) dragged.current = true;
    if (!dragged.current) return;
    el.style.transition = "none";
    el.style.translate = `0 ${d.dy < 0 ? d.dy : rubberBand(d.dy, 24)}px`;
  };
  const onPointerEnd = (e: ReactPointerEvent) => {
    const d = drag.current;
    const el = panel.current;
    drag.current = null;
    if (!d || !el || !dragged.current) return;
    const flick = d.dy / Math.max(1, e.timeStamp - d.t) < -0.5; // px/ms upwards
    el.style.transition = "translate 200ms var(--ease-out)";
    el.style.translate = "";
    if (e.type === "pointerup" && (d.dy < -48 || flick)) {
      el.style.transition = "";
      setOpenOn(null);
    } else el.addEventListener("transitionend", () => (el.style.transition = ""), { once: true });
  };

  return (
    <>
      {/* Scrim: dims the page behind (stage the focus) and is one big tap target to close (pointerdown above). */}
      {open && <div aria-hidden className={`absolute inset-x-0 top-full z-30 h-dvh bg-background/50 lg:hidden ${animate ? "transition-opacity duration-150 starting:opacity-0" : ""}`} />}
      <div
        ref={panel}
        id="site-menu"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        // A drag is not a tap: don't follow the link it started on.
        onClickCapture={(e) => {
          if (!dragged.current) return;
          dragged.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
        className={`lg:contents ${
          open
            ? `max-lg:absolute max-lg:inset-x-0 max-lg:top-full max-lg:z-40 max-lg:flex max-lg:touch-pan-x max-lg:flex-col max-lg:gap-3 max-lg:border-b max-lg:bg-background max-lg:px-4 max-lg:pt-3 max-lg:pb-4 max-lg:shadow-float sm:max-lg:px-6 ${animate ? "origin-top-right transition-[opacity,scale] duration-150 starting:scale-[0.97] starting:opacity-0" : ""}`
            : "max-lg:hidden"
        }`}
      >
        {menu}
      </div>
      <div className="ml-auto flex items-center gap-2.5 whitespace-nowrap sm:gap-4 lg:-ml-4">
        {controls}
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls="site-menu"
          aria-label={label}
          // detail 0: Enter or Space, not a pointer. Nothing opened from the keyboard animates (DESIGN.md).
          onClick={(e) => {
            setAnimate(e.detail > 0);
            setOpenOn(open ? null : path);
          }}
          className="group/burger tactile-sm hit-pad -mr-2 inline-flex size-10 items-center justify-center rounded-md hover:bg-accent lg:hidden [&_svg]:size-5"
        >
          <IconSwap on={open} from={<MenuIcon aria-hidden />} to={<XIcon aria-hidden className="-rotate-90 transition-[rotate] duration-200 group-aria-expanded/burger:rotate-0" />} />
        </button>
      </div>
    </>
  );
}

const SEARCH = 'main input[name="q"]';

/** Typing somewhere else (the assistant box, a text field; not checkboxes or buttons): leave Ctrl/⌘+K to it (e.g. macOS Ctrl+K kills to line end). */
function typingElsewhere(t: EventTarget | null) {
  const typing = "textarea, select, input:not([type]), input:is([type=text], [type=search], [type=email], [type=url], [type=tel], [type=password], [type=number])";
  return t instanceof HTMLElement && (t.isContentEditable || t.matches(typing)) && !t.matches(SEARCH);
}

const noSubscribe = () => () => {};
const keyHint = () => (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K");

/** The platform's shortcut as a keycap (⌘K or Ctrl K). Renders nothing on the server, so hydration matches. */
export function KeyHint({ className }: { className?: string }) {
  const hint = useSyncExternalStore(noSubscribe, keyHint, () => null);
  return hint && <kbd aria-hidden className={className}>{hint}</kbd>;
}

// Its own chunk, fetched when the pointer reaches the pill (or it gets focus) or else on first open, so no route's
// first-load JS grows (PERF-03) and the first click doesn't wait for it (Doherty, T10).
const Palette = dynamic(() => import("./command-palette"), { ssr: false });
const prefetch = () => void import("./command-palette").catch(() => {});

/**
 * "Command ⌘K" pill: ⌘K / Ctrl+K or a click opens the search palette, a modal over the page. A plain link
 * underneath, so without JS it still goes to /search. Opened with the pointer, the palette grows out of the pill;
 * opened from the keyboard (the shortcut, or Enter on the pill) it appears at once (DESIGN.md: frequent, keyboard).
 */
export function CommandPill({ href, text, label, palette }: { href: string; text: string; label: string; palette: PaletteStrings }) {
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState<PaletteOrigin>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || typingElsewhere(e.target)) return;
      e.preventDefault();
      setOrigin(null);
      setLoaded(true);
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <a
        href={href}
        aria-keyshortcuts="Meta+K Control+K"
        aria-haspopup="dialog"
        onPointerEnter={prefetch}
        onFocus={prefetch}
        onClick={(e) => {
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          // detail 0: Enter on the focused pill.
          setOrigin(e.detail > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null);
          setLoaded(true);
          setOpen(true);
        }}
        className="glass hit-pad inline-flex size-9 shrink-0 items-center justify-center gap-2 rounded-full border border-border-strong text-caption text-muted-foreground transition-colors hover:bg-glass-hover hover:text-foreground lg:w-auto lg:pr-1.5 lg:pl-3"
      >
        {/* Optical centre: the lens is heavier than the handle, so the icon alone (phones) sits half a pixel down-right. */}
        <SearchIcon aria-hidden className="size-4 shrink-0 max-lg:translate-x-[0.5px] max-lg:translate-y-[0.5px]" />
        <span className="hidden lg:inline">{text}</span>
        <KeyHint className="hidden rounded-full border px-2 py-0.5 font-mono text-label lg:inline" />
        <span className="sr-only">{label}</span>
      </a>
      {loaded && <Palette open={open} onOpenChange={setOpen} origin={origin} action={href} s={palette} />}
    </>
  );
}
