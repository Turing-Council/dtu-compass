import type { Metadata } from "next";
import { PAGE_BODY } from "@/components/info-page";
import { PageHead } from "@/components/page-head";
import { api } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { Account } from "./account";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.account.title, description: t.account.lead, robots: { index: false } };
}

/**
 * `/account` (ACC-03, ACC-05): the signed-in student's profile and access tokens. The browser asks for everything personal with
 * the session cookie, so this shell is the same for everyone (02-architecture §4.6); only the list of programmes comes from here.
 */
export default async function AccountPage() {
  const { t, locale, href } = await getI18n();
  const lines = await api
    .datasetInfo()
    .then((i) => i.study_lines.map((l) => ({ value: l.code, label: l.name })))
    .catch(() => []); // the list is a convenience: the rest of the page works without it
  const { title, lead, signedOut, unavailable, unavailableText, client } = t.account;
  return (
    <div className={`${PAGE_BODY} flex flex-col gap-6 lg:gap-10`}>
      <PageHead title={title} text={lead} />
      <Account
        page={{ signedOut, unavailable, unavailableText, onThisPage: t.info.onThisPage }}
        personal={t.personal}
        s={{ ...client, today: t.when.today, yesterday: t.when.yesterday, themes: t.menu.themes, close: t.personal.close, cancel: t.personal.cancel, failed: t.personal.failed }}
        locale={locale}
        periods={t.periods}
        lines={lines}
        links={{ approvals: href("/approvals"), data: href("/privacy#your-account") }}
      />
    </div>
  );
}
