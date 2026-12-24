"use client";

import { Popover } from "@base-ui/react/popover";
import {
  ArrowLeftRightIcon,
  ArrowUpRightIcon,
  BookOpenIcon,
  CircleCheckIcon,
  GlobeIcon,
  InfoIcon,
  LayoutGridIcon,
  LinkIcon,
  ListIcon,
  LockIcon,
  LogOutIcon,
  type LucideIcon,
  MessageSquareIcon,
  MonitorIcon,
  MoonIcon,
  RefreshCwIcon,
  SunIcon,
  UserIcon,
} from "lucide-react";
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useMedia, WIDE } from "@/components/motion/use-media";
import { Window } from "@/components/ui/dialog";
import { FLOAT, MenuDivider, ROW, rowLook, RowWords } from "@/components/ui/menu";
import { moveFocus } from "@/lib/arrow-keys";
import type { Dict } from "@/lib/i18n";
import { COMPARE_IN_NAV, GITHUB, inLocale } from "@/lib/nav";
import { rememberLocale } from "./locale-switch";
import type { Person } from "./site-menu";
import { chooseTheme, readTheme, subscribeTheme, type Theme, THEMES } from "./theme";

export type MenuStrings = Dict["menu"] & { menu: string; close: string; compare: string; github: string; pages: Dict["footer"]["pages"] };

const PAGES = [
  ["about", InfoIcon],
  ["methodology", ListIcon],
  ["data", RefreshCwIcon],
  ["faq", MessageSquareIcon],
  ["help", BookOpenIcon],
  ["privacy", LockIcon],
] as const;
const THEME_ICONS: Record<Theme, LucideIcon> = { system: MonitorIcon, light: SunIcon, dark: MoonIcon };
// Each language in its own words, whichever one the page is in.
const LANGUAGES = [
  { to: "en", name: "English", detail: undefined },
  { to: "da", name: "Dansk", detail: "Kursusteksten vises på dansk, når DTU har den" },
] as const;

type View = "main" | "language" | "theme";
type RowProps = { icon?: LucideIcon; label: string; detail?: string; endText?: string; selected?: boolean; lang?: string; newTab?: string; href?: string; busy?: boolean; onPress?: () => void };

/** One row: a link or a button. `selected` (true or false) makes it one of a set of choices. */
function Row({ icon: Icon, label, detail, endText, selected, lang, newTab, href, busy, onPress }: RowProps) {
  const shared = {
    role: selected === undefined ? "menuitem" : "menuitemradio",
    "aria-checked": selected,
    tabIndex: -1,
    lang,
    className: `${ROW} ${rowLook({ selected })} max-lg:min-h-12`,
  };
  const inside = (
    <>
      {Icon && <Icon aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />}
      <RowWords label={label} detail={detail} selected={selected} />
      {newTab && <span className="sr-only"> ({newTab})</span>}
      {endText && <span className="shrink-0 text-small text-muted-foreground">{endText}</span>}
    </>
  );
  return href ? (
    <a href={href} {...shared} onClick={onPress} {...(newTab ? { target: "_blank", rel: "noopener" } : {})}>
      {inside}
    </a>
  ) : (
    <button type="button" {...shared} onClick={onPress} aria-disabled={busy || undefined} aria-busy={busy || undefined}>
      {inside}
    </button>
  );
}

/**
 * The menu of the person button, and below 1024 px the same rows as a sheet from the bottom, with the pages of the site and
 * your own first (ACC-03, UX-03). Language and Theme open their list in the same place. Arrow keys move, Enter chooses, Esc
 * closes, and the focus goes back to the button. Sign-in is a plain link through the council sign-in; it is offered only
 * when the api has one. Sign-out is a same-origin POST (CSRF-checked by the api; it also ends the Keycloak session
 * server-side) whose answer is the page to load next.
 */
export default function SiteMenuBody({
  open,
  onOpenChange,
  button,
  me,
  waiting,
  s,
  locale,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  button: RefObject<HTMLButtonElement | null>;
  me: Person;
  waiting: number;
  s: MenuStrings;
  locale: "en" | "da";
}) {
  const wide = useMedia(WIDE);
  const list = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>("main");
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "system" as Theme);
  const [leaving, setLeaving] = useState(false);
  const path = usePathname() || "/";
  const search = useSearchParams().toString();
  const page = (p: string) => (locale === "da" ? "/da" : "") + p;

  const first = () => list.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? list.current?.querySelector<HTMLElement>("[role^=menuitem]");
  // The row that was pressed is gone when the list changes: the focus goes on in the new one.
  const shown = useRef<View>("main");
  useEffect(() => {
    if (shown.current !== view && open) first()?.focus();
    shown.current = view;
  }, [view, open]);

  const change = (next: boolean) => {
    onOpenChange(next);
    if (!next) setView("main");
  };
  const signOut = async () => {
    if (leaving) return;
    setLeaving(true); // feedback at once: the request and the page load after it take a moment
    // A full page load either way: every part of the page may depend on who is signed in.
    const r = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    const to = r?.ok ? ((await r.json()) as { redirect_to: string }).redirect_to : null;
    if (to) location.assign(to);
    else location.reload();
  };

  const settings = (
    <>
      <Row icon={GlobeIcon} label={s.language} endText={s.thisLanguage} onPress={() => setView("language")} />
      <Row icon={THEME_ICONS[theme]} label={s.theme} endText={s.themes[theme]} onPress={() => setView("theme")} />
    </>
  );
  const pages = PAGES.map(([p, icon]) => <Row key={p} icon={icon} label={s.pages[p]} href={page(`/${p}`)} />);

  let rows;
  if (view === "language") {
    rows = LANGUAGES.map(({ to, name, detail }) =>
      to === locale ? (
        <Row key={to} label={name} detail={detail} lang={to} selected onPress={() => change(false)} />
      ) : (
        <Row key={to} label={name} detail={detail} lang={to} selected={false} href={inLocale(path, search, to) + location.hash} onPress={() => rememberLocale(to)} />
      ),
    );
  } else if (view === "theme") {
    rows = THEMES.map((x) => (
      <Row
        key={x}
        icon={THEME_ICONS[x]}
        label={s.themes[x]}
        selected={x === theme}
        onPress={() => {
          chooseTheme(x);
          change(false);
        }}
      />
    ));
  } else {
    rows = (
      <>
        {me === null && (
          <>
            <Row icon={UserIcon} label={s.signIn} detail={s.signInNote} href={`/api/auth/login?return_to=${encodeURIComponent(path + (search ? `?${search}` : ""))}`} />
            <MenuDivider />
          </>
        )}
        {me && (
          <>
            {wide && (
              <>
                <div className="px-2.5 py-1.5">
                  <p className="truncate text-detail font-semibold">{me.display_name}</p>
                  <p className="text-small text-muted-foreground">{s.councilAccount}</p>
                </div>
                <MenuDivider />
              </>
            )}
            <Row icon={LayoutGridIcon} label={s.plans} href={page("/plans")} />
            <Row icon={CircleCheckIcon} label={s.approvals} endText={waiting > 0 ? s.waiting.replace("{n}", String(waiting)) : undefined} href={page("/approvals")} />
            <Row icon={UserIcon} label={s.account} href={page("/account")} />
            <MenuDivider />
          </>
        )}
        {!wide && COMPARE_IN_NAV && (
          <>
            <Row icon={ArrowLeftRightIcon} label={s.compare} href={page("/compare")} />
            <MenuDivider />
          </>
        )}
        {settings}
        {/* On a wide screen a signed-in menu is about the person; the pages are in the footer. */}
        {!(wide && me) && (
          <>
            <MenuDivider />
            {pages}
          </>
        )}
        {!wide && (
          <>
            <MenuDivider />
            <Row icon={LinkIcon} label={s.pages.connect} href={page("/connect")} />
            <Row icon={ArrowUpRightIcon} label={s.github} href={GITHUB} newTab={s.newTab} />
          </>
        )}
        {me && (
          <>
            <MenuDivider />
            <Row icon={LogOutIcon} label={leaving ? s.signingOut : s.signOut} busy={leaving} onPress={signOut} />
          </>
        )}
      </>
    );
  }

  const title = view === "main" ? (me ? me.display_name : s.menu) : s[view];
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // Tab leaves a menu, so it closes, and the focus is on its button. In the sheet Tab goes to the cross.
    if (wide && e.key === "Tab") {
      e.preventDefault();
      change(false);
    } else moveFocus(e, "[role^=menuitem]");
  };
  const menu = (
    <div ref={list} role="menu" aria-label={title} onKeyDown={onKeyDown}>
      {rows}
    </div>
  );
  if (!wide)
    return (
      <Window kind="sheet" open={open} onOpenChange={change} title={title} closeLabel={s.close} initialFocus={() => first() ?? true} finalFocus={button} contentClassName="gap-0 px-2 lg:px-2">
        {menu}
      </Window>
    );
  return (
    <Popover.Root open={open} onOpenChange={change}>
      <Popover.Portal>
        <Popover.Positioner anchor={button} align="end" sideOffset={6} collisionPadding={8} className="z-50">
          <Popover.Popup aria-label={title} initialFocus={() => first() ?? true} finalFocus={button} className={`${FLOAT} max-h-(--available-height) w-74 p-2`}>
            {menu}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
