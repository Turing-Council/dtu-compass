import type { ReactNode } from "react";
import { GoLink } from "@/components/go-link";
import { OnThisPage, type Part } from "@/components/on-this-page";
import { PageHead } from "@/components/page-head";
import { SELECT_BOX, SelectArrow } from "@/components/ui/select-box";
import type { I18n, TextLinkTo } from "@/lib/i18n";

/** The space of a page that is only text, on the page's own ground. */
export const PAGE_BODY = "mx-auto w-full max-w-360 px-(--gutter) pt-4 pb-6 lg:pt-10 lg:pb-(--page-end)";

/**
 * The text pages (ADM-01): title, the list of parts (`parts`) and one column of text, 680 px wide. Without `parts` there is no
 * list and the text stands on the left. The end of the page is `seeAlso`.
 */
export function InfoPage({ i18n, title, lead, parts, wide, seeAlso, children }: { i18n: I18n; title: string; lead: ReactNode; parts?: Part[]; wide?: boolean; seeAlso: TextLinkTo[]; children: ReactNode }) {
  const { info } = i18n.t;
  return (
    <div className={`${PAGE_BODY} flex flex-col gap-5 lg:gap-10`}>
      <PageHead title={title} text={lead} />
      <div className="flex flex-col gap-5 lg:flex-row lg:gap-16">
        {parts && <OnThisPage parts={parts} title={info.onThisPage} closeLabel={info.close} box={SELECT_BOX} arrow={<SelectArrow />} />}
        <div className={`flex w-full max-w-reading min-w-0 flex-col gap-8 ${wide ? "lg:gap-12" : "lg:gap-10"}`}>
          {children}
          <SeeAlso links={seeAlso} i18n={i18n} />
        </div>
      </div>
    </div>
  );
}

/** Where to go on from a text page. On a phone the links stand under each other. */
export function SeeAlso({ links, i18n: { t, href } }: { links: TextLinkTo[]; i18n: Pick<I18n, "t" | "href"> }) {
  return (
    <nav aria-labelledby="see-also-h" className="flex flex-col gap-5 border-t pt-6 lg:gap-3 print:hidden">
      <h2 id="see-also-h" className="text-detail font-semibold">
        {t.info.seeAlso}
      </h2>
      <ul className="flex gap-6 max-lg:flex-col lg:flex-wrap">
        {links.map((to) => (
          <li key={to[0]} className="flex">
            <GoLink to={to} href={href} newTab={t.info.newTab} arrow={false} />
          </li>
        ))}
      </ul>
    </nav>
  );
}
