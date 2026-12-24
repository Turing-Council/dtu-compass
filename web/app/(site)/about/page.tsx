import type { Metadata } from "next";
import { GoLink } from "@/components/go-link";
import { InfoPage } from "@/components/info-page";
import { TextSection } from "@/components/text-section";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.info.about.title, description: t.info.about.description, alternates: alternates(locale, "/about") };
}

/** ADM-01: what DTU Compass is, who makes it, and the credit to DTU Course Analyzer (v1). */
export default async function AboutPage() {
  const i18n = await getI18n();
  const { t, href } = i18n;
  const { h1, lead, sections } = t.info.about;
  const pages = t.footer.pages;
  return (
    <InfoPage i18n={i18n} title={h1} lead={lead} parts={sections.map(({ id, title }) => ({ id, title }))} seeAlso={[["/methodology", pages.methodology], ["/faq", pages.faq], ["/data", pages.data]]}>
      {sections.map(({ link, ...s }) => (
        <TextSection key={s.id} {...s}>
          {link && <GoLink to={link} href={href} newTab={t.info.newTab} className="-mt-2 self-start" />}
        </TextSection>
      ))}
    </InfoPage>
  );
}
