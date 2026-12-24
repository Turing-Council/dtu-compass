import type { Metadata } from "next";
import { CompassStills } from "@/components/compass/stills";
import { CourseCard, hitTitle } from "@/components/course-card";
import { CourseMenu } from "@/components/course-menu";
import { courseMenuStrings } from "@/components/course-menu-strings";
import { FilterMenus } from "@/components/filter-menus";
import { HomeHero } from "@/components/home/hero";
import { NeedleNumbers, needleWhen, NeedleWork } from "@/components/home/needle-numbers";
import { Key } from "@/components/key";
import { SaveButton } from "@/components/save-button";
import { SortMenu } from "@/components/sort-menu";
import { buttonVariants } from "@/components/ui/button-variants";
import { countText, fill } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { sortHref } from "@/lib/search-params";
import { homeData, type HomeData } from "./data";

const COUNCIL = "Turing Council";

export async function generateMetadata(): Promise<Metadata> {
  const { locale, t } = await getI18n();
  return {
    title: { absolute: "DTU Compass" },
    description: t.siteDescription,
    alternates: alternates(locale, "/"),
  };
}

/** The search with the big compass, then the courses most students take. */
export default async function Home() {
  const [i18n, data] = await Promise.all([getI18n(), homeData()]);
  return (
    <>
      <Hero i18n={i18n} data={data} />
      <MostTaken i18n={i18n} data={data} />
    </>
  );
}

function Hero({ i18n, data }: { i18n: I18n; data: HomeData }) {
  const { t, tag, parts } = i18n;
  const { compass, metricLimits, thresholds } = data;
  const h = t.home;
  const names: Record<string, string> = t.compass.names;
  const departments = compass?.departments.map((d) => ({ ...d, name: names[d.code] ?? null })) ?? [];
  return (
    // It clips: the dial is wider than a narrow window.
    <section aria-labelledby="home-title" className="overflow-clip border-b bg-card">
      <HomeHero
        head={
          <>
            <p className="text-detail text-muted-foreground max-lg:hidden">
              {h.madeBy} <span className="font-semibold text-foreground">{COUNCIL}</span>
            </p>
            <h1 id="home-title" className="text-display">
              {h.title[0]} <br />
              {/* In this tight title l and æ ("læse") almost touch: a hair more between them. */}
              {h.title[1].split(/(?<=l)(?=æ)/).map((part, i) => (
                <span key={i} className={i > 0 ? "ml-[0.03em]" : undefined}>
                  {part}
                </span>
              ))}
            </h1>
            <p className="text-detail text-muted-foreground lg:text-control-lg">{h.lead}</p>
          </>
        }
        legend={<Legend i18n={i18n} />}
        stills={compass && <CompassStills pack={compass.pack} departments={departments} limits={compass.limits} best={compass.needle.code} results={[]} />}
        compass={
          compass && {
            pack: compass.pack,
            departments,
            limits: compass.limits,
            strings: { ...t.compass.card, few: parts.tile.few, smallSample: parts.smallSample },
            titlesHref: `${parts.base}/compass-titles?v=${data.release}`,
            tag,
            needle: {
              code: compass.needle.code,
              title: hitTitle(compass.needle, i18n.locale),
              when: needleWhen(compass.needle, parts),
              work: <NeedleWork c={compass.needle} limits={metricLimits} labels={parts} long />,
              numbers: <NeedleNumbers c={compass.needle} limits={metricLimits} minStudents={thresholds.minShareN} labels={parts} />,
            },
          }
        }
        s={t.searchWindow}
        t={{ search: t.search.button, narrow: h.placeholderNarrow, pointsAt: t.compass.pointsAt, try: h.try, or: h.or }}
        base={parts.base}
      />
    </section>
  );
}

/** What the dots mean: beside the dial on a computer, under it on a phone. */
function Legend({ i18n }: { i18n: I18n }) {
  const { t, parts } = i18n;
  const c = t.compass;
  return (
    <div role="group" aria-label={t.home.legend} className="flex flex-col gap-1 max-lg:items-center max-lg:px-4 lg:absolute lg:top-120 lg:left-[calc(var(--gutter)+30rem)] lg:gap-1.5 min-[85rem]:top-115 min-[85rem]:left-[calc(var(--gutter)+38.125rem)]">
      <p className="flex flex-wrap items-baseline gap-x-3 max-lg:justify-center lg:flex-col lg:gap-1.5">
        <span className="text-small font-semibold max-lg:text-tiny">{c.eachDot}</span> <span className="text-small text-muted-foreground">{c.further}</span>
      </p>
      <p className="flex gap-3 lg:flex-col lg:gap-1.5">
        <Key mark="heavy">
          <span className="max-lg:hidden">{parts.heavyLong}</span>
          <span className="lg:hidden">{parts.heavy}</span>
        </Key>
        <Key mark="normal">{parts.normal}</Key>
        <Key mark="light">{parts.light}</Key>
      </p>
    </div>
  );
}

const FOUR = "@min-[56.25rem]:hidden";
const SIX = "hidden @min-[56.25rem]:inline @min-[75rem]:hidden";
const EIGHT = "hidden @min-[75rem]:inline";

/** The courses most students take, as the server sorts them. Four on a phone, six or eight where there is room. */
function MostTaken({ i18n, data }: { i18n: I18n; data: HomeData }) {
  const { t, tag, parts } = i18n;
  const { taken, total, metricLimits, thresholds, compass } = data;
  const menu = courseMenuStrings(i18n);
  const h = t.home;
  const all = parts.base + sortHref({}, "students_per_term");
  const widths = ([[4, FOUR], [6, SIX], [8, EIGHT]] as const).map(([n, cls]) => [Math.min(n, taken.length), cls] as const);
  return (
    <section aria-labelledby="home-courses" className="mx-auto w-full max-w-[calc(var(--container-content)+2*var(--gutter))] px-(--gutter) pt-4 pb-6 lg:pt-7 lg:pb-18">
      {taken.length === 0 ? (
        <div className="flex flex-col gap-1 py-6">
          <h2 id="home-courses" className="text-section">
            {h.none}
          </h2>
          <p className="text-muted-foreground">{h.noneHint}</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 lg:justify-start">
            <h2 id="home-courses" className="text-card-title lg:mr-4 lg:text-section min-[85rem]:mr-5">
              {countText(total, h.count, tag)}
            </h2>
            <FilterMenus s={t.filterMenus} days={t.days} dayNames={Object.values(t.weekdays)} tag={tag} base={parts.base} total={total} workload={compass?.limits ?? null} />
            <div className="ml-auto hidden items-center gap-2 lg:flex">
              {/* The longer Danish names leave no room for it at 1024 px; the button's own name says it too. */}
              <span aria-hidden className={`text-detail text-muted-foreground ${i18n.locale === "da" ? "max-xl:hidden" : ""}`}>
                {t.sorting.by}
              </span>
              <SortMenu s={t.sorting} closeLabel={t.filterMenus.close} base={parts.base} sort="students_per_term" />
            </div>
          </div>
          <div className="@container">
            <ol className="mt-4 grid gap-3 lg:mt-5 lg:gap-5 @min-[37.5rem]:grid-cols-2 @min-[56.25rem]:grid-cols-3 @min-[75rem]:grid-cols-4 @max-[56.25rem]:[&>li:nth-child(n+5)]:hidden @max-[75rem]:[&>li:nth-child(n+7)]:hidden">
              {taken.map((c) => (
                <CourseCard
                  key={c.code}
                  c={c}
                  limits={metricLimits}
                  minStudents={thresholds.minShareN}
                  labels={parts}
                  transitionName
                  corner={
                    <>
                      <CourseMenu code={c.code} title={hitTitle(c, i18n.locale)} official={`https://kurser.dtu.dk/course/${c.academic_year}/${c.code}`} periods={c.offered_periods} gone={c.discontinued} s={menu} tag={tag} base={parts.base} />
                      <SaveButton code={c.code} labels={{ save: parts.save, saveProblem: parts.saveProblem }} />
                    </>
                  }
                />
              ))}
            </ol>
            <div className="flex flex-col items-center gap-3 pt-8 text-center lg:pt-9">
              <p className="text-detail text-muted-foreground tabular-nums">
                {widths.map(([n, cls]) => (
                  <span key={cls} className={cls}>
                    {n >= total ? countText(total, parts.all, tag) : fill(parts.showing, { n: n.toLocaleString(tag), total: total.toLocaleString(tag) })}
                  </span>
                ))}
              </p>
              {total > 4 && (
                <a href={all} className={`${buttonVariants({ variant: "secondary" })} max-lg:w-full`}>
                  {fill(h.showAll, { n: total.toLocaleString(tag) })}
                </a>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
