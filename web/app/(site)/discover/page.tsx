import type { Metadata } from "next";
import { FilterFields } from "@/components/filters";
import { api } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { DiscoverForm } from "./discover-form";
import { Intro, ResultsSkeleton } from "./results";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.discover.title, description: t.discover.description, alternates: alternates(locale, "/discover") };
}

/**
 * /discover, the recommender (REC-01…08). Works without an account: the basket lives in localStorage. Inputs
 * are posted to a server function, never put in the URL (§5); see DiscoverForm.
 */
export default async function DiscoverPage() {
  const i18n = await getI18n();
  const d = i18n.t.discover;
  const info = await api.datasetInfo(); // 503 / unreachable throws: the route's error boundary answers 5xx
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-10">
      <h1 className="text-h2">{d.title}</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">{d.lead}</p>
      <DiscoverForm s={d.client} filtersTitle={d.filters} filters={<FilterFields info={info} state={{}} i18n={i18n} />} noscript={d.noscript} pending={<ResultsSkeleton />}>
        <Intro i18n={i18n} />
      </DiscoverForm>
    </div>
  );
}
