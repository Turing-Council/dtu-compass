import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHead } from "@/components/page-head";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { FindLike, SavedList } from "./saved-list";
// The cards come from a server function; this import puts the client parts they use into the page's manifest.
import "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  // The list is one browser's own: nothing for a search engine.
  return { title: t.savedPage.title, robots: { index: false }, alternates: alternates(locale, "/saved") };
}

/** The courses bookmarked in this browser (SRCH-06). The server draws the frame; the list is read in the browser. */
export default async function SavedPage() {
  const { t, parts, locale, tag } = await getI18n();
  const s = t.savedPage;
  const head = {
    full: (
      <PageHead title={s.title} text={s.intro} className="max-lg:gap-0">
        <FindLike text={s.findLike} prefix={parts.base} className="max-lg:hidden" />
      </PageHead>
    ),
    bare: <PageHead title={s.title} />,
  };
  return (
    <Suspense>
      <SavedList s={s} sorting={{ ...t.sorting, names: { saved: s.savedSort, ...t.sorting.names } }} menuWords={t.courseMenu} pick={t.planPick} bar={t.compareBar} labels={{ save: parts.save, saveProblem: parts.saveProblem, chosen: parts.chosen }} prefix={parts.base} locale={locale} tag={tag} head={head} />
    </Suspense>
  );
}
