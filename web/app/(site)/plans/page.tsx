import { History, List, Lock, Monitor } from "lucide-react";
import type { Metadata } from "next";
import { PageHead } from "@/components/page-head";
import { Point, PointCard } from "@/components/point";
import { getI18n } from "@/lib/i18n-server";
import { planProgrammes } from "../plan/programmes";
import { MyPlans } from "./my-plans";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.plans.title, description: t.plans.description, robots: { index: false } };
}

/**
 * `/plans`: the plans in the signed-in student's account (PLAN-01), and the ones only this browser has. The browser asks for
 * everything personal with the session cookie, so this shell is the same for everyone (02-architecture §4.6).
 */
export default async function PlansPage() {
  const { t, locale } = await getI18n();
  const { title, lead, about, page, client } = t.plans;
  return (
    <MyPlans title={title} lead={lead} head={<PageHead title={title} text={lead} />} page={page} s={client} w={t.plan.windows} when={t.when} personal={t.personal} assistant={t.assistant} locale={locale} programmes={await planProgrammes()}>
      <PointCard id="about-h" title={about.title}>
        <Point icon={Monitor} title={about.devices[0]} text={about.devices[1]} />
        <Point icon={Lock} title={about.private[0]} text={about.private[1]} />
        <Point icon={History} title={about.versions[0]} text={about.versions[1]} />
        <Point icon={List} title={about.max[0]} text={about.max[1]} />
      </PointCard>
    </MyPlans>
  );
}
