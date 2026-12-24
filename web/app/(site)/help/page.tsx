import type { Metadata } from "next";
import { GoLink } from "@/components/go-link";
import { InfoPage } from "@/components/info-page";
import { TextSection } from "@/components/text-section";
import { BETA } from "@/lib/beta";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.help.title, description: t.help.description, alternates: alternates(locale, "/help") };
}

/** "How to use DTU Compass": one short step per part of the site, each with a link to it, and what beta means while it is one. */
export default async function HelpPage() {
  const i18n = await getI18n();
  const { t, href } = i18n;
  const { h1, lead } = t.help;
  const sections = BETA ? [...t.help.sections, t.help.beta] : t.help.sections;
  const pages = t.footer.pages;
  return (
    <InfoPage i18n={i18n} title={h1} lead={lead} parts={sections.map(({ id, title }) => ({ id, title }))} seeAlso={[["/faq", pages.faq], ["/methodology", pages.methodology], ["/about", pages.about]]}>
      {sections.map(({ link, ...s }) => (
        <TextSection key={s.id} {...s}>
          {link && <GoLink to={link} href={href} newTab={t.info.newTab} className="-mt-2 self-start" />}
        </TextSection>
      ))}
    </InfoPage>
  );
}
