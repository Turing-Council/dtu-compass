import type { Metadata } from "next";
import { getI18n } from "@/lib/i18n-server";
import { Approvals } from "../approvals";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.approvals.title, description: t.approvals.description, robots: { index: false } };
}

/**
 * `/approvals` and `/approvals/{id}` (the `approve_url` agents hand the student, AGT-08): the signed-in owner's open
 * requests. Everything personal is fetched by the browser with the session cookie, so this shell is the same for
 * everyone and carries no user data (02-architecture §4.6).
 */
export default async function ApprovalsPage(props: PageProps<"/approvals/[[...id]]">) {
  const { id } = await props.params;
  const { t, locale } = await getI18n();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 md:py-14">
      <h1 className="text-h1 text-balance">{t.approvals.title}</h1>
      <p className="mt-2 text-muted-foreground">{t.approvals.client.lead}</p>
      <Approvals s={{ ...t.approvals.client, working: t.common.working, holding: t.common.holding, holdCancelled: t.common.holdCancelled, pressAgain: t.common.pressAgain }} locale={locale} focus={id?.[0] ?? null} />
    </div>
  );
}
