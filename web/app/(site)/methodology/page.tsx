import type { Metadata } from "next";
import { InfoPage, SeeAlso, Sections } from "@/components/info-page";
import { getI18n } from "@/lib/i18n-server";
import { api, ApiError } from "@/lib/api/client";
import { METHODOLOGY_PROSE } from "@/lib/methodology";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.info.methodology.title, description: t.info.methodology.description, alternates: alternates(locale, "/methodology") };
}

/**
 * ADM-01: how every metric is computed. The prose is in lib/methodology.ts; the formulas come from
 * get_dataset_info (backend/dtuca/domain/formulas.py), under the section named by their id prefix.
 */
export default async function MethodologyPage() {
  const i18n = await getI18n();
  const m = i18n.t.info.methodology;
  const formulas = await api
    .datasetFormulas()
    .then((d) => d.formulas)
    .catch((e: unknown) => {
      if (e instanceof ApiError) return null; // prose and a calm note below, not an error page
      throw e;
    });
  const da = i18n.locale === "da";
  const sections = METHODOLOGY_PROSE[i18n.locale].map((s) => ({
    ...s,
    list: formulas
      ?.filter((f) => f.id.split(".")[0] === s.id.replace("-", "_"))
      .map((f) => `${da ? f.name_da : f.name_en}: ${da ? f.formula_da : f.formula_en}`),
  }));
  return (
    <InfoPage eyebrow={m.eyebrow} title={m.h1} lead={m.lead}>
      <nav aria-label={m.toc} className="mt-8">
        <ul className="flex flex-wrap gap-x-6 gap-y-1">
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="inline-flex min-h-11 items-center text-link underline">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <Sections sections={sections} />
      {!formulas?.length && <p className="mt-8 text-muted-foreground">{m.formulasDown}</p>}
      <p className="mt-8 text-caption font-normal text-muted-foreground">
        {m.source}{" "}
        <a href="https://github.com/Turing-Council/dtu-compass/blob/main/backend/dtuca/domain/formulas.py" className="font-mono text-code text-link underline">
          backend/dtuca/domain/formulas.py
        </a>
        .
      </p>
      <SeeAlso current="methodology" i18n={i18n} />
    </InfoPage>
  );
}
