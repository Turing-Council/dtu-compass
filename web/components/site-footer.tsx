import { BetaTag } from "@/components/beta-tag";
import { Logo } from "@/components/compass-mark";
import { TabBar } from "@/components/tab-bar";
import { getI18n } from "@/lib/i18n-server";
import { FOOTER_SECTIONS, GITHUB, SECTION_PATH } from "@/lib/nav";
import { type SourceDates, sourceLines } from "@/lib/sources";

/**
 * Global footer, dark in both themes: who makes this, where the numbers come from with one date per source (CAT-12), and
 * every page of the site in three labelled columns. `dates` are the dataset's ISO dates (`get_dataset_info`); a source
 * without a date is left out, and without any date the line only names the sources.
 * The tab bar comes after it. Below 1024 px the footer keeps its height free at the end (`--tab-bar`, globals.css), so nothing is under the bar.
 */
export async function SiteFooter({ dates }: { dates: SourceDates }) {
  const { t, locale, href } = await getI18n();
  const f = t.footer;
  const lines = sourceLines(dates);
  const long = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const page = (p: keyof typeof f.pages): [string, string] => [href(`/${p}`), f.pages[p]];
  const groups: [string, [string, string][]][] = [
    [f.groups.use, FOOTER_SECTIONS.map((s) => [href(SECTION_PATH[s]), t.header[s]])],
    [f.groups.about, [page("about"), page("methodology"), page("faq"), page("privacy")]],
    [f.groups.more, [page("help"), page("connect"), page("data"), [GITHUB, f.github]]],
  ];
  return (
    <>
    <footer className="scheme-dark mt-auto border-t bg-footer pb-[var(--dock-room,0px)] text-detail text-footer-foreground">
      <div className="mx-auto flex max-w-[calc(var(--container-content)+2*var(--gutter))] flex-col gap-7 px-(--gutter) pt-8 pb-[calc(2.5rem+var(--tab-bar))] lg:flex-row lg:justify-between lg:gap-18 lg:pt-12 lg:pb-14">
        <div className="contents lg:flex lg:max-w-[26.25rem] lg:flex-col lg:gap-3.5">
          <p className="flex flex-wrap items-center gap-2.5 text-footer-strong">
            <Logo on="footer" />
            <BetaTag text={t.beta.tag} on="footer" />
          </p>
          <div className="flex flex-col gap-3.5 max-lg:order-last">
            <p>{f.madeBy}</p>
            <p>
              {lines.length === 0 && f.sourcesOnly /* the server is away */}
              {lines.map(({ key, date }) => {
                const [before, after] = f.sources[key].split("{date}");
                return (
                  <span key={key}>
                    {before}
                    <time dateTime={date}>{long.format(new Date(date))}</time>
                    {after}{" "}
                  </span>
                );
              })}
            </p>
          </div>
        </div>
        <nav aria-label={f.nav} className="grid grid-cols-2 gap-x-4 gap-y-7 lg:grid-cols-[repeat(3,10rem)] lg:gap-x-18">
          {groups.map(([title, links]) => (
            <div key={title}>
              <h2 className="flex min-h-7.5 items-center font-semibold text-footer-strong">{title}</h2>
              <ul>
                {links.map(([to, text]) => (
                  <li key={to}>
                    <a href={to} className="inline-flex min-h-11 items-center underline-offset-4 hover:text-footer-strong hover:underline lg:min-h-7.5">
                      {text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </footer>
    <TabBar label={t.header.nav} names={{ courses: t.header.courses, plan: t.header.plan, saved: t.header.saved }} prefix={locale === "da" ? "/da" : ""} />
    </>
  );
}
