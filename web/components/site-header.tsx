import Link from "next/link";
import { AccountControl } from "@/components/account-control";
import { CompassMark } from "@/components/compass-mark";
import { LocaleSwitch } from "@/components/locale-switch";
import { SearchForm } from "@/components/search-form";
import { ThemeToggle } from "@/components/theme-toggle";
import { getI18n } from "@/lib/i18n-server";

/**
 * Global header: always navy (`scheme-dark`), with the mark, course search, "Connect your AI", the language
 * switch, the theme switch and sign-in (only when the api offers it). `search={false}` hides the search box (the home page has its own).
 */
export async function SiteHeader({ search = true }: { search?: boolean }) {
  const i18n = await getI18n();
  const { t, locale, href } = i18n;
  return (
    <header className="scheme-dark border-b bg-background text-foreground">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-3 px-4 sm:gap-x-6 py-3 sm:px-6">
        <Link href={href("/")} className="-m-1 flex items-center gap-2.5 rounded-md p-1 font-semibold tracking-[-0.01em]">
          <CompassMark tile={false} small className="size-7" />
          {/* Below 420 px the mark alone, so the nav stays on the same row (the name is still the link's label). */}
          <span className="max-[419px]:sr-only">DTU Compass</span>
        </Link>
        {search && <SearchForm i18n={i18n} className="order-last basis-full md:order-none md:max-w-sm md:flex-1 md:basis-auto" />}
        {/* Phones: one row next to the mark; "Connect your AI" is also in the footer. */}
        <div className="ml-auto flex items-center gap-2.5 whitespace-nowrap sm:gap-4">
          <a href={href("/plan")} className="-m-1 rounded-md p-1 text-caption underline-offset-4 hover:underline">
            {t.header.plan}
          </a>
          <a href={href("/discover")} className="-m-1 rounded-md p-1 text-caption underline-offset-4 hover:underline">
            {t.header.discover}
          </a>
          <a href={href("/connect")} className="-m-1 hidden rounded-md p-1 text-caption underline-offset-4 hover:underline sm:inline">
            {t.header.connect}
          </a>
          <LocaleSwitch to={locale === "da" ? "en" : "da"} text={t.header.switchText} label={t.header.switchLabel} />
          <ThemeToggle texts={{ names: t.header.theme, label: t.header.themeLabel, title: t.header.themeTitle }} />
          <AccountControl texts={{ signIn: t.header.signIn, signOut: t.header.signOut, signedInAs: t.header.signedInAs, account: t.header.account }} accountHref={href("/account")} />
        </div>
      </div>
    </header>
  );
}
