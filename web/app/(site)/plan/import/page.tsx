import type { Metadata } from "next";
import { getI18n } from "@/lib/i18n-server";
import { PlanLoader } from "../loader";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  // The plan is in the URL fragment, which never reaches the server: every import link renders this same page.
  return { title: t.plan.importTitle, description: t.plan.importDescription, robots: { index: false } };
}

/** `/plan/import#v1.…` (02-architecture §5.1): decoded in the browser, previewed, then added as a new plan (ACC-01). */
export default async function PlanImportPage() {
  const { t, locale } = await getI18n();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 md:py-10">
      <h1 className="text-h2">{t.plan.importTitle}</h1>
      <PlanLoader s={t.plan.client} w={t.plan.windows} locale={locale} mode="import" />
    </div>
  );
}
