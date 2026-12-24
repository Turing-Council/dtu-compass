import type { Metadata } from "next";
import { GoLink } from "@/components/go-link";
import { InfoPage } from "@/components/info-page";
import { Question } from "@/components/question";
import { TextSection } from "@/components/text-section";
import { getThresholds } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { FALLBACK_THRESHOLDS } from "@/lib/thresholds";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.info.faq.title, description: t.info.faq.description, alternates: alternates(locale, "/faq") };
}

/** ADM-01: questions and answers. Each answer has its own address, which opens it (`/faq#track`). */
export default async function FaqPage() {
  const i18n = await getI18n();
  const { t, href } = i18n;
  const { h1, lead, groups } = t.info.faq;
  const pages = t.footer.pages;
  // The answers say "{n}" where the published cut-off goes (#76). Static text: with the API down it still renders.
  const { minShareN } = await getThresholds().catch(() => FALLBACK_THRESHOLDS);
  return (
    <InfoPage i18n={i18n} title={h1} lead={lead} parts={groups.map(({ id, title }) => ({ id, title }))} seeAlso={[["/methodology", pages.methodology], ["/data", pages.data], ["/help", pages.help]]}>
      {groups.map((g) => (
        <TextSection key={g.id} id={g.id} title={g.title}>
          <div className="-mt-2 flex flex-col">
            {g.items.map((item) => (
              <Question key={item.id} id={item.id} question={item.q}>
                <p>{item.a.replace("{n}", String(minShareN))}</p>
                {item.link && <GoLink to={item.link} href={href} newTab={t.info.newTab} />}
              </Question>
            ))}
          </div>
        </TextSection>
      ))}
    </InfoPage>
  );
}
