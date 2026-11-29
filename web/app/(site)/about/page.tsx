import type { Metadata } from "next";
import { InfoPage, SeeAlso, Sections } from "@/components/info-page";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.info.about.title, description: t.info.about.description, alternates: alternates(locale, "/about") };
}

/** ADM-01: what DTU Compass is, who makes it, and the credit to DTU Course Analyzer (v1). */
export default async function AboutPage() {
  const i18n = await getI18n();
  const a = i18n.t.info.about;
  return (
    <InfoPage eyebrow="Turing Council" title={a.h1} lead={a.lead}>
      <Sections sections={a.sections} />
      <p className="mt-8 flex flex-wrap gap-x-6 gap-y-1">
        <a href={a.links.repo} className="inline-flex min-h-11 items-center text-link underline">
          {a.links.github}
        </a>
        <a href={a.links.v1Url} className="inline-flex min-h-11 items-center text-link underline">
          {a.links.v1}
        </a>
      </p>
      <SeeAlso current="about" i18n={i18n} />
    </InfoPage>
  );
}
