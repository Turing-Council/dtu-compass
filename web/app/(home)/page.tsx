import type { Metadata } from "next";
import { BitGridStrip } from "@/components/bit-grid-strip";
import { GradeDistribution } from "@/components/grade-distribution";
import { SearchForm } from "@/components/search-form";
import { Badge } from "@/components/ui/badge";
import { getI18n } from "@/lib/i18n-server";
import { SAMPLE_COURSE } from "@/lib/sample-data";
import { FALLBACK_THRESHOLDS } from "@/lib/thresholds";
import { alternates } from "@/lib/seo";

const EXAMPLES = ["02105", "01005", "02450"];

export async function generateMetadata(): Promise<Metadata> {
  const { locale, t } = await getI18n();
  return {
    title: { absolute: "DTU Compass" },
    description: t.siteDescription,
    alternates: alternates(locale, "/"),
  };
}

export default async function Home() {
  const i18n = await getI18n();
  const { t, href } = i18n;
  return (
    <>
      <section className="scheme-dark bg-background text-foreground">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 pt-12 pb-14 sm:px-6 md:pt-20 md:pb-20 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-16">
          <div>
            <p className="label-mono text-muted-foreground">{t.home.eyebrow}</p>
            <h1 className="mt-4 text-h1 text-balance md:text-display">{t.home.h1}</h1>
            <p className="mt-5 max-w-xl text-muted-foreground">{t.home.lead}</p>
            <SearchForm size="lg" className="mt-8 max-w-xl" i18n={i18n} />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="label-mono text-muted-foreground">{t.home.try}</span>
              {EXAMPLES.map((code) => (
                // Plain links: nothing is prefetched, so the home page ships no router code for them.
                <Badge key={code} variant="outline" render={<a href={href(`/search?q=${code}`)} />} className="h-8 px-2.5">
                  {code}
                </Badge>
              ))}
              <a href={href("/random")} className="ml-2 inline-flex min-h-6 items-center text-caption underline underline-offset-4">
                {t.home.surprise}
              </a>
            </div>
          </div>
          <div className="self-start rounded-lg border bg-card p-5 lg:mt-2">
            <p className="font-semibold">
              <span className="label-mono">{SAMPLE_COURSE.code}</span> {t.home.sampleTitle}
            </p>
            <GradeDistribution grades={SAMPLE_COURSE.grades} caption={t.home.sampleCaption} className="mt-5" i18n={i18n} thresholds={FALLBACK_THRESHOLDS} />
          </div>
        </div>
        <BitGridStrip />
      </section>

      <section aria-labelledby="whats-here" className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 md:py-20">
        <h2 id="whats-here" className="text-h2">
          {t.home.whatH}
        </h2>
        <dl className="mt-6 max-w-3xl border-t">
          {t.home.features.map(([term, text]) => (
            <div key={term} className="grid gap-1 border-b py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
              <dt className="label-mono pt-1">{term}</dt>
              <dd className="text-muted-foreground">{text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
