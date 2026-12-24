import type { Metadata } from "next";
import { Banner } from "@/components/banner";
import { DefinitionRow } from "@/components/definition-row";
import { GoLink } from "@/components/go-link";
import { InfoPage } from "@/components/info-page";
import { SourceRow } from "@/components/source-row";
import { TextSection } from "@/components/text-section";
import { TextLink } from "@/components/ui/text-link";
import { api, ApiError, type DatasetInfo } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.info.data.title, description: t.info.data.description, alternates: alternates(locale, "/data") };
}

const CARD = "flex flex-col gap-3 rounded-xl border bg-card p-(--card-pad)";

/** ADM-01: where the data comes from, how fresh each part is (`get_dataset_info`), the licence and the credit. */
export default async function DataPage() {
  const i18n = await getI18n();
  const { t, locale, tag, href } = i18n;
  const { newTab, again, data: d } = t.info;
  const pages = t.footer.pages;
  const info: DatasetInfo | null = await api.datasetInfo().catch((e: unknown) => {
    if (e instanceof ApiError) return null; // only the dates and counts are missing then: this page is mostly text
    throw e;
  });
  const date = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const when = (iso: string | null | undefined) => (iso ? <time dateTime={iso}>{date.format(new Date(iso))}</time> : d.fresh.none);
  const n = (v: number) => v.toLocaleString(tag);
  const year = (y: string | undefined) => y?.replace("-", "–") ?? "";

  const parts = [
    { id: "fresh", title: d.fresh.title },
    ...(info ? [{ id: "contains", title: d.contains.title }] : []),
    { id: "sources", title: d.sourcesTitle },
    { id: d.licence.id, title: d.licence.title },
    { id: "wrong", title: d.wrong.title },
  ];
  return (
    <InfoPage i18n={i18n} title={d.h1} lead={d.lead} parts={parts} seeAlso={[["/methodology", pages.methodology], ["/about", pages.about], ["/privacy", pages.privacy]]}>
      <TextSection id="fresh" title={d.fresh.title}>
        {info ? (
          <dl className={CARD}>
            <DefinitionRow name={d.fresh.courses} value={when(info.data_as_of.info)} />
            <DefinitionRow name={d.fresh.grades} value={when(info.data_as_of.grades)} />
            <DefinitionRow name={d.fresh.evals} value={when(info.data_as_of.evals)} />
          </dl>
        ) : (
          <Banner
            tone="problem"
            role="alert"
            title={d.down.title}
            action={
              <TextLink href={href("/data")} prefetch={false} size="sm" kind="underlined">
                {again}
              </TextLink>
            }
          >
            {d.down.text}
          </Banner>
        )}
      </TextSection>
      {info && (
        <TextSection id="contains" title={d.contains.title}>
          <dl className={`${CARD} tabular-nums`}>
            <DefinitionRow name={d.contains.courses} value={d.contains.coursesValue(n(info.counts.current_courses), n(info.counts.courses))} />
            <DefinitionRow name={d.contains.offerings} value={d.contains.offeringsValue(n(info.counts.offerings))} />
            <DefinitionRow name={d.contains.teachers} value={n(info.counts.teachers)} />
            {info.academic_years.length > 0 && <DefinitionRow name={d.contains.years} value={d.contains.yearsValue(year(info.academic_years.at(-1)), year(info.academic_years[0]))} />}
          </dl>
        </TextSection>
      )}
      <TextSection id="sources" title={d.sourcesTitle}>
        <ul className={CARD}>
          {d.sources.map(([name, url, text]) => (
            <SourceRow key={name} name={name} href={url} text={text} newTab={newTab} />
          ))}
        </ul>
      </TextSection>
      <TextSection id={d.licence.id} title={d.licence.title} paras={d.licence.paras}>
        {d.licence.link && <GoLink to={d.licence.link} href={href} newTab={newTab} className="-mt-2 self-start" />}
      </TextSection>
      <TextSection id="wrong" title={d.wrong.title} paras={[d.wrong.course[0]]}>
        <GoLink to={d.wrong.course[1]} href={href} newTab={newTab} className="-mt-2 self-start" />
        <p className="text-body text-secondary-foreground">{d.wrong.other[0]}</p>
        <GoLink to={d.wrong.other[1]} href={href} newTab={newTab} className="-mt-2 self-start" />
      </TextSection>
    </InfoPage>
  );
}
