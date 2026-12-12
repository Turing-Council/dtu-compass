import Link from "next/link";
import { AccountControl } from "@/components/account-control";
import { CompassMark } from "@/components/compass-mark";
import { CommandPill, HeaderNav } from "@/components/header-nav";
import { McpBanner } from "@/components/mcp-banner";
import { LocaleSwitch } from "@/components/locale-switch";
import { ThemeToggle } from "@/components/theme-toggle";
import { getI18n } from "@/lib/i18n-server";

/**
 * Global header, part of the canvas (translucent, hairline bottom border; follows the theme): the mark and
 * wordmark, the nav (Explore, Planner, Compare) with the current one underlined, a "Command ⌘K" pill
 * that opens the search palette, the language switch, the theme switch and sign-in (only when
 * the api offers it).
 */
export async function SiteHeader() {
  const i18n = await getI18n();
  const { t, locale, href } = i18n;
  const nav = [
    { href: href("/search"), text: t.explore.nav },
    { href: href("/plan"), text: t.header.plan },
    { href: href("/compare"), text: t.header.compare },
  ];
  return (
    <>
    <header className="border-b bg-background/60 text-foreground">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-2.5 gap-y-1 px-4 py-3 sm:gap-x-8 sm:px-6">
        <Link href={href("/")} className="-m-1 flex items-center gap-2.5 rounded-md p-1 text-lg font-bold tracking-[-0.02em]">
          <CompassMark small className="size-8" />
          {/* Below 420 px the mark alone (the name is still the link's label). */}
          <span className="max-[419px]:sr-only">DTU Compass</span>
        </Link>
        <HeaderNav label={t.header.nav} items={nav} />
        <div className="ml-auto flex items-center gap-2.5 whitespace-nowrap sm:gap-4">
          <CommandPill href={href("/search")} text={t.header.command} label={t.header.commandLabel} palette={t.header.palette} />
          <LocaleSwitch to={locale === "da" ? "en" : "da"} text={t.header.switchText} label={t.header.switchLabel} />
          <ThemeToggle texts={{ names: t.header.theme, label: t.header.themeLabel, title: t.header.themeTitle }} />
          <AccountControl texts={{ signIn: t.header.signIn, signOut: t.header.signOut, signedInAs: t.header.signedInAs, account: t.header.account }} accountHref={href("/account")} />
        </div>
      </div>
    </header>
    <McpBanner i18n={i18n} />
    </>
  );
}
