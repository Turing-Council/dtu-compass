import type { Metadata } from "next";
import { FilterFields } from "@/components/filters";
import { api } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { readState } from "@/lib/search-params";
import { alternates } from "@/lib/seo";
import { DiscoverForm } from "./discover-form";
import { DiscoverResults } from "./results";

export async function generateMetadata({ searchParams }: PageProps<"/discover">): Promise<Metadata> {
  const { t, locale } = await getI18n();
  const query = Object.keys(await searchParams).length > 0;
  return { title: t.discover.title, description: t.discover.description, alternates: alternates(locale, "/discover"), robots: query ? { index: false } : undefined };
}

/**
 * /discover, the recommender (REC-01…08). Works without an account: the basket lives in localStorage.
 * Without JS the form is a GET form and this page renders recommendations from the interests alone.
 */
export default async function DiscoverPage({ searchParams }: PageProps<"/discover">) {
  const i18n = await getI18n();
  const d = i18n.t.discover;
  const raw = await searchParams;
  const params = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v : v === undefined ? [] : [v]]));
  const info = await api.datasetInfo(); // 503 / unreachable throws: the route's error boundary answers 5xx
  const interests = params.interests?.[0] ?? "";
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 md:py-10">
      <h1 className="text-h2">{d.title}</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">{d.lead}</p>
      <DiscoverForm
        action={i18n.href("/discover")}
        s={d.client}
        interests={interests}
        filtersTitle={d.filters}
        filters={<FilterFields info={info} state={readState(params)} i18n={i18n} />}
        noscript={d.noscript}
        hasResults={interests.trim() !== ""}
      >
        <DiscoverResults basket={[]} params={params} />
      </DiscoverForm>
    </div>
  );
}
