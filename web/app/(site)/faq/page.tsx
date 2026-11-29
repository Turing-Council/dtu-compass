import type { Metadata } from "next";
import Link from "next/link";
import { InfoPage, SeeAlso } from "@/components/info-page";
import { getThresholds } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { FALLBACK_THRESHOLDS } from "@/lib/thresholds";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.info.faq.title, description: t.info.faq.description, alternates: alternates(locale, "/faq") };
}

/** ADM-01: the FAQ (v1's `/faq` keeps working), rewritten for what DTU Compass is today. */
export default async function FaqPage() {
  const i18n = await getI18n();
  const { t, href } = i18n;
  const f = t.info.faq;
  // The answers say "{n}" where the published cut-off goes (#76). Static text: with the API down it still renders.
  const { minShareN } = await getThresholds().catch(() => FALLBACK_THRESHOLDS);
  return (
    <InfoPage
      eyebrow="FAQ"
      title={f.h1}
      lead={
        <>
          {f.lead}{" "}
          <Link href={href("/methodology")} className="text-link underline">
            {f.leadLink}
          </Link>
          .
        </>
      }
    >
      <dl className="mt-10 border-t">
        {f.items.map((item) => (
          <div key={item.q} className="border-b py-6">
            <dt className="font-semibold">{item.q}</dt>
            <dd className="mt-2 text-muted-foreground">
              {item.a.replace("{n}", String(minShareN))}
              {item.link && (
                <>
                  {" "}
                  {item.link[0].startsWith("/") ? (
                    <Link href={href(item.link[0])} className="text-link underline">
                      {item.link[1]}
                    </Link>
                  ) : (
                    <a href={item.link[0]} className="text-link underline">
                      {item.link[1]}
                    </a>
                  )}
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <SeeAlso current="faq" i18n={i18n} />
    </InfoPage>
  );
}
