import type { Metadata } from "next";
import { api } from "@/lib/api/client";
import { getI18n } from "@/lib/i18n-server";
import { Account } from "./account";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.account.title, description: t.account.description, robots: { index: false } };
}

/**
 * `/account` (ACC-03, ACC-05): the signed-in student's profile and personal access tokens. Like /approvals, everything
 * personal is fetched by the browser with the session cookie, so this shell is the same for everyone (§4.6); only the
 * study lines for the programme list come from here.
 */
export default async function AccountPage() {
  const { t, locale, href } = await getI18n();
  const lines = await api
    .datasetInfo()
    .then((i) => i.study_lines.map((l) => ({ code: l.code, name: l.name })))
    .catch(() => []); // the programme list is a convenience: the rest of the page works without it
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 md:py-14">
      <h1 className="text-h1 text-balance">{t.account.title}</h1>
      <p className="mt-2 text-muted-foreground">{t.account.description}</p>
      <Account s={{ ...t.account.client, working: t.common.working, holding: t.common.holding, holdCancelled: t.common.holdCancelled, pressAgain: t.common.pressAgain }} locale={locale} periods={t.periods} lines={lines} links={{ approvals: href("/approvals"), privacy: href("/privacy#your-account") }} />
    </div>
  );
}
