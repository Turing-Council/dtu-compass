import type { Metadata } from "next";
import { getI18n } from "@/lib/i18n-server";
import { pageMetadata } from "@/lib/seo";
import { PlanLoader } from "./loader";
import { planProgrammes } from "./programmes";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return pageMetadata(locale, "/plan", t.plan.title, t.plan.description);
}

/**
 * /plan, the study planner (PLAN-01…12, ACC-01). Local plans live in this browser's localStorage; a signed-in student's
 * account plans are fetched by the browser with the session cookie. The page itself is the same for everyone and carries
 * no plan state (02-architecture §4.6). Not CDN-cached, so it gets the
 * nonce CSP (ADR-002). The planner's code loads after the shell (loader.tsx) to keep first-load JS in budget.
 */
export default async function PlanPage() {
  const { t, locale } = await getI18n();
  return <PlanLoader s={t.plan.client} w={t.plan.windows} a={t.assistant} locale={locale} mode="plan" programmes={await planProgrammes()} />;
}
