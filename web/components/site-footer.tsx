import { BitGridStrip } from "@/components/bit-grid-strip";
import { getI18n } from "@/lib/i18n-server";

/**
 * Global footer: always navy. Turing Council endorsement (the real kit lockup), data freshness, links.
 * `dataAsOf` is the dataset's ISO date (`get_dataset_info`); `null` hides the line until data exists.
 * `strip={false}` drops the bit grid on pages that already show one (home hero), so it never repeats.
 */
export async function SiteFooter({ dataAsOf, strip = true }: { dataAsOf: string | null; strip?: boolean }) {
  const { t, locale, href } = await getI18n();
  const date = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const link = "inline-flex min-h-6 items-center justify-self-start underline-offset-4 hover:underline"; // 24 px high: WCAG 2.5.8
  return (
    <footer className={`scheme-dark mt-auto bg-background text-foreground ${strip ? "" : "border-t"}`}>
      {strip && <BitGridStrip />}
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 md:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-4">
          <p className="label-mono text-muted-foreground">{t.footer.madeBy}</p>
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
          <a href="https://github.com/Turing-Council/dtu-compass" className={link}>{t.footer.github}</a>
          <a href="https://kurser.dtu.dk" className={link}>{t.footer.dtu}</a>
        </nav>
      </div>
      {dataAsOf && (
        <div className="border-t">
          <p className="label-mono mx-auto max-w-6xl px-4 py-4 text-muted-foreground sm:px-6">
            {t.footer.dataAsOf} <time dateTime={dataAsOf}>{date.format(new Date(dataAsOf))}</time>
          </p>
        </div>
      )}
    </footer>
  );
}
