import type { Metadata } from "next";
import { InfoPage, SeeAlso, Sections } from "@/components/info-page";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.info.methodology.title, description: t.info.methodology.description, alternates: alternates(locale, "/methodology") };
}

/**
 * ADM-01: how every metric is computed. The text follows the docstrings in backend/dtuca/domain/metrics.py
 * (grades, evaluations, students per term) and catalogue/search.py (best value), and the small-sample
 * thresholds in the web components (MIN_SHARE_N, SMALL_SAMPLE, FEW_VOTES). Change both together.
 */
export default async function MethodologyPage() {
  const i18n = await getI18n();
  const m = i18n.t.info.methodology;
  return (
    <InfoPage eyebrow={m.eyebrow} title={m.h1} lead={m.lead}>
      <nav aria-label={m.toc} className="mt-8">
        <ul className="flex flex-wrap gap-x-6 gap-y-1">
          {m.sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="inline-flex min-h-11 items-center text-link underline">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <Sections sections={m.sections} />
      <p className="mt-8 text-caption font-normal text-muted-foreground">
        {m.source}{" "}
        <a href="https://github.com/Turing-Council/dtu-compass/blob/main/backend/dtuca/domain/metrics.py" className="font-mono text-link underline">
          backend/dtuca/domain/metrics.py
        </a>
        .
      </p>
      <SeeAlso current="methodology" i18n={i18n} />
    </InfoPage>
  );
}
