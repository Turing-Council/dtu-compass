import type { Metadata } from "next";
import { Banner } from "@/components/banner";
import { DefinitionRow } from "@/components/definition-row";
import { Formula } from "@/components/formula";
import { InfoPage } from "@/components/info-page";
import { TextLink } from "@/components/ui/text-link";
import { TextSection } from "@/components/text-section";
import { Table } from "@/components/ui/table";
import { api, ApiError } from "@/lib/api/client";
import type { TextLinkTo } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { EXAMPLE_COURSE, examples, formulasOf, limitRows, METHODOLOGY_PROSE } from "@/lib/methodology";
import { alternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.info.methodology.title, description: t.info.methodology.description, alternates: alternates(locale, "/methodology") };
}

/** The API's answer, or null when it gives none; any other fault is an error. */
const orNull = (e: unknown) => {
  if (e instanceof ApiError) return null;
  throw e;
};

/**
 * ADM-01: how every number is made. The text is in lib/methodology.ts. The formulas and the limits of the words Low and High
 * come from get_dataset_info, and the examples are the numbers of a real course. Without them half a page would mislead, so
 * a message stands in their place.
 */
export default async function MethodologyPage() {
  const i18n = await getI18n();
  const { t, tag, locale, href } = i18n;
  const m = t.info.methodology;
  const pages = t.footer.pages;
  const [info, course] = await Promise.all([
    api.datasetFormulas().catch(orNull),
    api.getCourses({ codes: [EXAMPLE_COURSE], detail: "full" }).then((r) => r.courses[0] ?? null).catch(orNull),
  ]);
  const elsewhere: TextLinkTo[] = [["/data", pages.data], ["/faq", pages.faq]];
  if (!info?.formulas?.length)
    return (
      <InfoPage i18n={i18n} title={m.h1} lead={m.lead} seeAlso={[...elsewhere, ["/about", pages.about]]}>
        <Banner
          tone="problem"
          role="alert"
          title={m.down.title}
          action={
            <TextLink href={href("/methodology")} prefetch={false} size="sm" kind="underlined">
              {t.info.again}
            </TextLink>
          }
        >
          {m.down.text}
        </Banner>
      </InfoPage>
    );

  const example = examples(course, info.metric_limits, m.example, tag);
  const sections = METHODOLOGY_PROSE[locale];
  const minSample = String(info.metric_limits[0]?.min_sample);
  return (
    <InfoPage i18n={i18n} title={m.h1} lead={m.lead} wide parts={sections.map(({ id, title }) => ({ id, title }))} seeAlso={[...elsewhere, t.info.source]}>
      {sections.map((s) => {
        const formulas = formulasOf(info.formulas ?? [], s.id, locale);
        return (
          <TextSection key={s.id} id={s.id} title={s.title} paras={s.paras.map((p) => p.replace("{n}", minSample))}>
            {s.id === "levels" && <Table name={m.table.name} head={m.table.head} rows={limitRows(info.metric_limits, m.table, tag)} />}
            {s.id === "hidden" ? (
              <dl className="flex flex-col gap-3 rounded-xl border bg-card p-(--card-pad)">
                {formulas.map((f) => (
                  <DefinitionRow key={f.id} name={f.name} value={f.text} />
                ))}
              </dl>
            ) : (
              formulas.length > 0 && (
                <div className="flex flex-col gap-3">
                  {formulas.map(({ id, ...f }) => (
                    <Formula key={id} {...f} example={example[id]} />
                  ))}
                </div>
              )
            )}
          </TextSection>
        );
      })}
    </InfoPage>
  );
}
