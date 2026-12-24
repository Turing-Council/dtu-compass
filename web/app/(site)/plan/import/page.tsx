import type { Metadata } from "next";
import { getI18n } from "@/lib/i18n-server";
import { PlanLoader } from "../loader";
import { planProgrammes } from "../programmes";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  // The plan is in the URL fragment, which never reaches the server: every import link renders this same page.
  return { title: t.plan.importTitle, description: t.plan.importDescription, robots: { index: false } };
}

/** `/plan/import` brings in a plan after a preview (ACC-01); with `#v1.…` (02-architecture §5.1) it shows the plan of that link, view only (SHR-01). */
export default async function PlanImportPage() {
  const { t, locale } = await getI18n();
  return <PlanLoader s={t.plan.client} w={t.plan.windows} locale={locale} mode="import" programmes={await planProgrammes()} />;
}
