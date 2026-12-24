import { Pencil, Share, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { PAGE_BODY } from "@/components/info-page";
import { PageHead } from "@/components/page-head";
import { Point, PointCard } from "@/components/point";
import { getI18n } from "@/lib/i18n-server";
import { Approvals } from "../approvals";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.approvals.title, description: t.approvals.description, robots: { index: false } };
}

/**
 * `/approvals` and `/approvals/{id}` (the `approve_url` agents hand the student, AGT-08): the signed-in owner's open requests. The
 * browser asks for everything personal with the session cookie, so this shell is the same for everyone (02-architecture §4.6).
 */
export default async function ApprovalsPage(props: PageProps<"/approvals/[[...id]]">) {
  const { id } = await props.params;
  const { t, locale, href } = await getI18n();
  const { title, lead, may, page } = t.approvals;
  return (
    <div className={`${PAGE_BODY} flex flex-col gap-6 lg:gap-10`}>
      <PageHead title={title} text={lead} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,17fr)_minmax(0,13fr)] lg:items-start lg:gap-10 xl:gap-20">
        <Approvals s={page} personal={t.personal} card={t.assistant.request} locale={locale} path={href("/approvals")} focus={id?.[0] ?? null} />
        <PointCard id="may-h" title={may.title}>
          <Point icon={Pencil} title={may.change[0]} text={may.change[1]} />
          <Point icon={Share} title={may.link[0]} text={may.link[1]} />
          <Point icon={Trash2} title={may.delete[0]} text={may.delete[1]} />
        </PointCard>
      </div>
    </div>
  );
}
