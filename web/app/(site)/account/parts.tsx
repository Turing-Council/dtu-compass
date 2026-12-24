"use client";

import { ArrowUpRight, ChevronRight, Globe } from "lucide-react";
import { usePathname } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";
import { rememberLocale } from "@/components/locale-switch";
import { OnThisPage } from "@/components/on-this-page";
import { SettingsRow } from "@/components/settings-row";
import { TextSection } from "@/components/text-section";
import { chooseTheme, readTheme, subscribeTheme, type Theme, THEMES } from "@/components/theme";
import { THEME_ICONS } from "@/components/theme-icons";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Menu, MenuItem } from "@/components/ui/menu";
import { TextLink } from "@/components/ui/text-link";
import { callTool } from "@/lib/call-tool";
import type { Dict } from "@/lib/i18n";
import { inLocale } from "@/lib/nav";
import type { SelectOption } from "@/lib/select-options";
import type { Loaded } from "./account";
import { ProfileForm } from "./profile";
import { Tokens } from "./tokens";

export type AccountStrings = Dict["account"]["client"] & Pick<Dict["when"], "today" | "yesterday"> & Pick<Dict["menu"], "themes"> & Pick<Dict["personal"], "close" | "cancel" | "failed">;
export type AccountProps = { loaded: Loaded; s: AccountStrings; onThisPage: string; locale: "en" | "da"; periods: Record<string, string>; lines: SelectOption[]; links: { approvals: string; data: string } };

/** The parts of the account page (ACC-03, ACC-05), in one column beside the list of parts. A phone has no list: the page is short. */
export function Parts({ loaded, s, onThisPage, locale, periods, lines, links }: AccountProps) {
  const parts = useMemo(() => [{ id: "profile", title: s.profile }, { id: "tokens", title: s.tokens }, { id: "more", title: s.more }], [s]);
  return (
    <div className="flex lg:gap-16">
      <div className="max-lg:hidden">
        <OnThisPage parts={parts} title={onThisPage} closeLabel={s.close} box="" arrow={null} />
      </div>
      <div className="flex w-full max-w-reading min-w-0 flex-col gap-8 lg:gap-12">
        <TextSection id="profile" title={s.profile}>
          <ProfileForm saved={loaded.me} s={s} periods={periods} lines={lines} />
          <div className="flex flex-col gap-4 pt-4">
            <LanguageRow s={s} to={locale === "en" ? "da" : "en"} />
            <ThemeRow s={s} />
          </div>
        </TextSection>
        <TextSection id="tokens" title={s.tokens} paras={[s.tokensText]}>
          <Tokens list={loaded.tokens} s={s} locale={locale} />
        </TextSection>
        <TextSection id="more" title={s.more}>
          <div className="flex flex-col">
            <MoreRow title={s.approvals} text={s.approvalsText} href={links.approvals} s={s} />
            <MoreRow title={s.data} text={s.dataText} href={links.data} s={s} />
            {loaded.accountUrl && <MoreRow title={s.council} text={s.councilText} href={loaded.accountUrl} s={s} newTab />}
          </div>
        </TextSection>
      </div>
    </div>
  );
}

/** A plain link to this page in the other language, as in the header; the press also saves it, here and on the account. */
function LanguageRow({ s, to }: { s: AccountStrings; to: "en" | "da" }) {
  const path = usePathname() || "/";
  return (
    <SettingsRow title={s.language} text={s.languageText}>
      <a
        href={inLocale(path, "", to)}
        hrefLang={to}
        onClick={() => {
          rememberLocale(to);
          void callTool("/api/v1/update_me", { locale: to }, { keepalive: true }); // goes on while the page changes
        }}
        className={buttonVariants({ variant: "secondary" })}
      >
        <Globe aria-hidden strokeWidth={1.75} />
        {s.switchLanguage}
      </a>
    </SettingsRow>
  );
}

function ThemeRow({ s }: { s: AccountStrings }) {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "system" as Theme);
  const Icon = THEME_ICONS[theme];
  return (
    <SettingsRow title={s.theme} text={s.themeText}>
      <Menu
        title={s.theme}
        closeLabel={s.close}
        align="end"
        trigger={
          <Button variant="secondary" icon={<Icon aria-hidden strokeWidth={1.75} />} arrow>
            <span className="sr-only">{s.theme}: </span>
            {s.themes[theme]}
          </Button>
        }
      >
        {THEMES.map((x) => {
          const Icon = THEME_ICONS[x];
          return <MenuItem key={x} icon={<Icon aria-hidden strokeWidth={1.75} />} label={s.themes[x]} selected={x === theme} onSelect={() => chooseTheme(x)} />;
        })}
      </Menu>
    </SettingsRow>
  );
}

function MoreRow({ title, text, href, newTab, s }: { title: string; text: string; href: string; newTab?: boolean; s: AccountStrings }) {
  const Icon = newTab ? ArrowUpRight : ChevronRight;
  return (
    <SettingsRow inline title={title} text={text}>
      <TextLink href={href} {...(newTab ? { target: "_blank", rel: "noopener" } : {})} endIcon={<Icon aria-hidden strokeWidth={1.75} className="size-4!" />} className="min-h-6 shrink-0">
        {s.open}
        <span className="sr-only">
          {" "}
          {title}
          {newTab && ` (${s.newTab})`}
        </span>
      </TextLink>
    </SettingsRow>
  );
}
