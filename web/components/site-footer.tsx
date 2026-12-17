import { FooterStrip } from "@/components/footer-strip";
import { TourIsland } from "@/components/tour-island";
import { getI18n } from "@/lib/i18n-server";

/**
 * Global footer: always navy (`scheme-dark`, the kit only has the TC lockup for dark backgrounds). Wordmark and
 * tagline, links in three labelled groups, the Turing Council endorsement (the real kit lockup), data freshness, and a thin four-band
 * study-line strip along the bottom edge (whole-council motif).
 * `dataAsOf` is the dataset's ISO date (`get_dataset_info`); `null` hides the line until data exists.
 */
export async function SiteFooter({ dataAsOf }: { dataAsOf: string | null }) {
  const { t, locale, href } = await getI18n();
  const date = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const groups: [string, [string, string][]][] = [
    [
      t.footer.groups.start,
      [
        [href("/help"), t.help.nav],
        // #tour starts the tour (components/tour-welcome.tsx).
        [`${href("/search")}#tour`, t.tour.replay],
        [href("/connect"), t.footer.connect],
      ],
    ],
    [
      t.footer.groups.about,
      [
        [href("/about"), t.footer.pages.about],
        [href("/faq"), t.footer.pages.faq],
        [href("/methodology"), t.footer.pages.methodology],
        [href("/data"), t.footer.pages.data],
        [href("/privacy"), t.footer.pages.privacy],
      ],
    ],
    [
      t.footer.groups.elsewhere,
      [
        ["https://github.com/Turing-Council/dtu-compass", t.footer.github],
        ["https://kurser.dtu.dk", t.footer.dtu],
      ],
    ],
  ];
  const link = "inline-flex min-h-6 items-center self-start text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"; // 24 px high: WCAG 2.5.8
  return (
    <>
    <footer className="scheme-dark mt-auto border-t bg-background text-foreground">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 md:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-4">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-h2 font-bold tracking-[-0.02em]">DTU Compass</span>
            <span className="text-caption font-normal text-muted-foreground">{t.footer.tagline}</span>
          </p>
          <p className="label-mono mt-2 text-muted-foreground">{t.footer.madeBy}</p>
          {/* Turing Council lockup from the brand kit (02-lockup), never redrawn. Min width 120 px. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, next/image would add client JS */}
          <img src="/brand/tc-lockup-horizontal-dark.svg" alt="Turing Council" width={140} height={60} />
          <p className="max-w-md text-caption font-normal text-muted-foreground">{t.footer.blurb}</p>
        </div>
        {/* Hick (T9): ten links read faster as three short labelled groups than as one list. */}
        <nav aria-label={t.footer.nav} className="grid grid-cols-2 gap-x-10 gap-y-8 text-caption sm:grid-cols-3">
          {groups.map(([title, links]) => (
            <div key={title} className="flex flex-col gap-2">
              <h2 className="label-mono text-muted-foreground">{title}</h2>
              {links.map(([to, text]) => (
                <a key={to} href={to} className={link}>
                  {text}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </div>
      {dataAsOf && (
        <div className="border-t">
          <p className="label-mono mx-auto max-w-7xl px-4 py-4 text-muted-foreground sm:px-6">
            {t.footer.dataAsOf} <time dateTime={dataAsOf} className="tabular-nums">{date.format(new Date(dataAsOf))}</time>
          </p>
        </div>
      )}
      <FooterStrip />
    </footer>
    {/* I-6: outside <footer>, whose last children globals.css counts. The demo course 02105 has grades and
        evaluations in production; e2e sets TOUR_COURSE to a fictional one. */}
    <TourIsland s={t.tour} course={process.env.TOUR_COURSE || "02105"} prefix={locale === "da" ? "/da" : ""} />
    </>
  );
}
