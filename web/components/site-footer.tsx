import { TourIsland } from "@/components/tour-island";
import { getI18n } from "@/lib/i18n-server";

const LINES = ["bg-accent-hcai", "bg-accent-mmc", "bg-accent-as", "bg-accent-cse"];

/**
 * Global footer: always navy (`scheme-dark`, the kit only has the TC lockup for dark backgrounds). Wordmark and
 * tagline, links, the Turing Council endorsement (the real kit lockup), data freshness, and a thin four-band
 * study-line strip along the bottom edge (whole-council motif).
 * `dataAsOf` is the dataset's ISO date (`get_dataset_info`); `null` hides the line until data exists.
 */
export async function SiteFooter({ dataAsOf }: { dataAsOf: string | null }) {
  const { t, locale, href } = await getI18n();
  const date = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const link = "inline-flex min-h-6 items-center justify-self-start text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"; // 24 px high: WCAG 2.5.8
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
        <nav aria-label={t.footer.nav} className="grid grid-cols-2 gap-x-10 gap-y-2 text-caption md:grid-cols-1">
          <a href={href("/about")} className={link}>{t.footer.pages.about}</a>
          <a href={href("/faq")} className={link}>{t.footer.pages.faq}</a>
          <a href={href("/methodology")} className={link}>{t.footer.pages.methodology}</a>
          <a href={href("/data")} className={link}>{t.footer.pages.data}</a>
          <a href={href("/privacy")} className={link}>{t.footer.pages.privacy}</a>
          <a href={href("/connect")} className={link}>{t.footer.connect}</a>
          <a href={href("/help")} className={link}>{t.help.nav}</a>
          {/* #tour starts the tour (components/tour-welcome.tsx). */}
          <a href={`${href("/search")}#tour`} className={link}>{t.tour.replay}</a>
          <a href="https://github.com/Turing-Council/dtu-compass" className={link}>{t.footer.github}</a>
          <a href="https://kurser.dtu.dk" className={link}>{t.footer.dtu}</a>
        </nav>
      </div>
      {dataAsOf && (
        <div className="border-t">
          <p className="label-mono mx-auto max-w-7xl px-4 py-4 text-muted-foreground sm:px-6">
            {t.footer.dataAsOf} <time dateTime={dataAsOf}>{date.format(new Date(dataAsOf))}</time>
          </p>
        </div>
      )}
      <div aria-hidden className="flex h-1">
        {LINES.map((c) => (
          <div key={c} className={`flex-1 ${c}`} />
        ))}
      </div>
    </footer>
    {/* I-6: outside <footer>, whose last children globals.css counts. The demo course 02105 has grades and
        evaluations in production; e2e sets TOUR_COURSE to a fictional one. */}
    <TourIsland s={t.tour} course={process.env.TOUR_COURSE || "02105"} prefix={locale === "da" ? "/da" : ""} />
    </>
  );
}
