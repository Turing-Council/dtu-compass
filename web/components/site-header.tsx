import Link from "next/link";
import { BetaButton } from "@/components/beta-tag";
import { Logo } from "@/components/compass-mark";
import { HeaderNav, HeaderStart, SavedLink, SearchButton } from "@/components/header-nav";
import { LocaleSwitch } from "@/components/locale-switch";
import { SiteMenu } from "@/components/site-menu";
import { getI18n } from "@/lib/i18n-server";
import { HEADER_SECTIONS } from "@/lib/nav";

/**
 * Top of every page, one row. From 1024 px: logo, the sections, search, Saved, language and the person button. Below:
 * logo (or a way back, HeaderStart), search and ☰; the sections are in the tab bar (site-footer.tsx renders it).
 * A course page can put its own buttons in `#top-bar-actions` (a portal) below 1024 px: search and ☰ then make room.
 * `ownSearch`: the page has a search field, so the header shows none (lib/nav.ts knows it of the home page and the results).
 */
export async function SiteHeader({ ownSearch }: { ownSearch?: boolean }) {
  const i18n = await getI18n();
  const { t, locale, href } = i18n;
  const h = t.header;
  const prefix = locale === "da" ? "/da" : "";
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex h-(--header-height) max-w-[calc(var(--container-content)+2*var(--gutter))] items-center pr-[calc(var(--gutter)-0.75rem)] pl-(--gutter) lg:gap-2 lg:pr-(--gutter)">
        <HeaderStart prefix={prefix} back={h.back} names={h.backTo}>
          <div className="flex shrink-0 items-center gap-1.5 lg:gap-2.5">
            <Link href={href("/")} className="-m-1 flex shrink-0 rounded-md p-1">
              <Logo nameClassName="max-[17em]:sr-only" />
            </Link>
            <BetaButton i18n={i18n} />
          </div>
        </HeaderStart>
        <HeaderNav label={h.nav} items={HEADER_SECTIONS.map((section) => ({ section, text: h[section] }))} prefix={prefix} />
        <div className="ml-auto" />
        <div id="top-bar-actions" className="peer/actions flex empty:hidden lg:hidden" />
        <div className="flex min-w-0 items-center peer-[:not(:empty)]/actions:max-lg:hidden lg:gap-2">
          <SearchButton href={href("/search")} text={h.command} prefix={prefix} s={t.searchWindow} own={ownSearch} />
          <SavedLink prefix={prefix} text={h.saved} units={h.savedCourses} />
          <LocaleSwitch to={locale === "da" ? "en" : "da"} text={h.switchText} label={h.switchLabel} />
          <SiteMenu s={{ ...t.menu, menu: h.menu, close: h.close, compare: h.compare, github: t.footer.github, pages: t.footer.pages }} locale={locale} />
        </div>
      </div>
    </header>
  );
}
