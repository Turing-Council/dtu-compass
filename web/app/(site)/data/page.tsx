import type { Metadata } from "next";
import { InfoPage, SeeAlso } from "@/components/info-page";
import { api, ApiError, type DatasetInfo } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.info.data.title, description: t.info.data.description, alternates: alternates(locale, "/data") };
}

/** ADM-01: where the data comes from, how fresh each part is (`get_dataset_info`), the licence and the credit. */
export default async function DataPage() {
  const i18n = await getI18n();
  const { t, locale, tag } = i18n;
  const d = t.info.data;
  const info: DatasetInfo | null = await api.datasetInfo().catch((e: unknown) => {
    if (e instanceof ApiError) return null; // a calm "not available" below, not an error page: this page is mostly text
    throw e;
  });
  const date = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const when = (iso: string | null | undefined) =>
    iso ? <time dateTime={iso}>{date.format(new Date(iso))}</time> : <span className="text-muted-foreground">{d.unknownDate}</span>;
  const n = (v: number) => v.toLocaleString(tag);

  return (
    <InfoPage eyebrow="Data" title={d.h1} lead={d.lead}>
      <section aria-labelledby="fresh-h" className="mt-12 border-t pt-6">
        <h2 id="fresh-h" className="text-h2">
          {d.freshness}
        </h2>
        {info ? (
          <>
            <dl className="mt-4 border-t">
              {(
                [
                  [d.infoLabel, info.data_as_of.info],
                  [d.gradesLabel, info.data_as_of.grades],
                  [d.evalsLabel, info.data_as_of.evals],
                ] as const
              ).map(([label, iso]) => (
                <div key={label} className="grid gap-1 border-b py-3 sm:grid-cols-[12rem_1fr] sm:gap-6">
                  <dt className="label-mono pt-1 text-muted-foreground">{label}</dt>
                  <dd className="tabular-nums">{when(iso)}</dd>
                </div>
              ))}
            </dl>
            <h3 className="mt-8 font-semibold">{d.contains}</h3>
            <p className="mt-2 text-muted-foreground tabular-nums">
              {d.counts(n(info.counts.current_courses), n(info.counts.courses), n(info.counts.offerings), n(info.counts.teachers))}
            </p>
            <p className="mt-2 text-muted-foreground">{d.years(info.academic_years.join(", "))}</p>
          </>
        ) : (
          <p className="mt-4 text-muted-foreground">{d.freshnessUnavailable}</p>
        )}
      </section>

      <section aria-labelledby="sources-h" className="mt-12 border-t pt-6">
        <h2 id="sources-h" className="text-h2">
          {d.sourcesH}
        </h2>
        <dl className="mt-4 border-t">
          {d.sources.map(([name, url, text]) => (
            <div key={name} className="grid gap-1 border-b py-3 sm:grid-cols-[12rem_1fr] sm:gap-6">
              <dt className="font-mono text-caption">
                <a href={url} className="hit-pad text-link underline">
                  {name}
                </a>
              </dt>
              <dd className="text-muted-foreground">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="licence-h" className="mt-12 border-t pt-6">
        <h2 id="licence-h" className="text-h2">
          {d.licenceH}
        </h2>
        <p className="mt-4 text-muted-foreground">
          {d.licence}{" "}
          <a href={d.licenceUrl} className="text-link underline">
            {d.licenceLink}
          </a>
        </p>
        <p className="mt-4 text-muted-foreground">{d.error}</p>
      </section>
      <SeeAlso current="data" i18n={i18n} />
    </InfoPage>
  );
}
