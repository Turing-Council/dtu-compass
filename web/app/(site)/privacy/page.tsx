import type { Metadata } from "next";
import { InfoPage, SeeAlso, Sections } from "@/components/info-page";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { AccountIsland } from "./account-island";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.info.privacy.title, description: t.info.privacy.description, alternates: alternates(locale, "/privacy") };
}

/** ADM-01 / PRIV-03: no cookies, no tracking; the only thing stored is the theme and language preference, in the browser. */
export default async function PrivacyPage() {
  const i18n = await getI18n();
  const p = i18n.t.info.privacy;
  return (
    <InfoPage eyebrow={i18n.t.info.updated} title={p.h1} lead={p.lead}>
      <Sections sections={p.sections} />
      <AccountIsland s={{ ...p.account, holding: i18n.t.common.holding, holdCancelled: i18n.t.common.holdCancelled, pressAgain: i18n.t.common.pressAgain }} />
      <SeeAlso current="privacy" i18n={i18n} />
    </InfoPage>
  );
}
