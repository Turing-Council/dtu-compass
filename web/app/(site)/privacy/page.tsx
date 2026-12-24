import type { Metadata } from "next";
import { DefinitionRow } from "@/components/definition-row";
import { GoLink } from "@/components/go-link";
import { InfoPage } from "@/components/info-page";
import { TextSection } from "@/components/text-section";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { AccountIsland } from "./account-island";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.info.privacy.title, description: t.info.privacy.description, alternates: alternates(locale, "/privacy") };
}

/**
 * ADM-01 / PRIV-03: what the site keeps in the browser, what it sends and what it stores. Whoever changes one of these
 * things changes the sentence in lib/i18n.ts in the same pull request. The last part, "Your account", also has the buttons
 * to download and delete.
 */
export default async function PrivacyPage() {
  const i18n = await getI18n();
  const { t, href } = i18n;
  const { h1, lead, browser, sections, account } = t.info.privacy;
  const { holding, holdCancelled, pressAgain } = t.common;
  const pages = t.footer.pages;
  return (
    <InfoPage
      i18n={i18n}
      title={h1}
      lead={lead}
      parts={[{ id: "browser", title: browser.title }, ...sections.map(({ id, title }) => ({ id, title }))]}
      seeAlso={[["/about", pages.about], ["/data", pages.data], ["/faq", pages.faq]]}
    >
      <TextSection id="browser" title={browser.title} paras={[browser.text]}>
        <dl className="flex flex-col gap-3 rounded-xl border bg-card p-(--card-pad)">
          {browser.rows.map(([name, value]) => (
            <DefinitionRow key={name} name={name} value={value} />
          ))}
        </dl>
      </TextSection>
      {sections.map(({ link, ...s }) => (
        <TextSection key={s.id} {...s}>
          {link && <GoLink to={link} href={href} newTab={t.info.newTab} className="-mt-2 self-start" />}
          {s.id === "your-account" && <AccountIsland s={{ ...account, holding, holdCancelled, pressAgain }} />}
        </TextSection>
      ))}
    </InfoPage>
  );
}
