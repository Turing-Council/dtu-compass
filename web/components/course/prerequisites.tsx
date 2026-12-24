import { ArrowRightIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Banner } from "@/components/banner";
import { CourseCode } from "@/components/course-code";
import { CourseLinkRow } from "@/components/course-link-row";
import { TextLink } from "@/components/ui/text-link";
import type { Course } from "@/lib/api/client";
import { beforeCourse, type Need, splitCodes } from "@/lib/course";
import { fill } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import { Card, Quote } from "./card";
import type { Others } from "./course-info";
import { Passed } from "./my-plan";

// What you need before a course and what it opens (CRS-07), in words and rows, never as a drawing.

/** A course code that leads to its page; one that DTU's catalogue does not have (an old code) is only text. */
const Code = ({ code, others, i18n }: { code: string; others: Others; i18n: I18n }) => <CourseCode code={code} href={others && !others.has(code) ? undefined : i18n.href(`/course/${code}`)} />;

/** Courses as rows with their name and when they run, in two columns when there is room. */
export function CourseLinks({ codes, others, i18n }: { codes: readonly string[]; others: Others; i18n: I18n }) {
  const w = i18n.t.coursePage;
  return (
    <ul className="-mx-2 grid gap-x-2 md:grid-cols-2 lg:mx-0 lg:max-xl:grid-cols-1">
      {codes.map((code) => {
        const other = others?.get(code);
        return (
          <li key={code} className="flex min-w-0 flex-col justify-center">
            {others && !other ? (
              <span className="flex min-h-11 items-center gap-3 px-2 py-2.5">
                <CourseCode code={code} />
                <span className="text-detail text-muted-foreground">{w.oldCode}</span>
              </span>
            ) : (
              <CourseLinkRow code={code} title={other?.title ?? ""} detail={other?.detail ?? (others ? null : <span aria-hidden className="skeleton-late"><span className="skeleton block h-4 w-40 max-w-full rounded-sm" /></span>)} href={i18n.href(`/course/${code}`)} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** One line of codes: "One of these 02402 02403", and which of them you passed. */
function NeedRow({ need, line = "border-t", others, i18n }: { need: Need; line?: string; others: Others; i18n: I18n }) {
  const w = i18n.t.coursePage;
  return (
    <li className={`flex flex-wrap items-center gap-2 py-3 max-lg:gap-y-5 ${line}`}>
      <span className="mr-0.5 text-body text-muted-foreground">{w.need[need.need]}</span>
      {need.codes.map((code) => (
        <Code key={code} code={code} others={others} i18n={i18n} />
      ))}
      <Passed codes={need.codes} text={w.passed} />
    </li>
  );
}

/**
 * One kind of need under its small title. `rows`, on the overview: a single group stands as courses with their names. On the
 * tab about prerequisites they are always lines of codes, and a line parts the two kinds.
 */
function Needs({ list, required, rows, others, i18n }: { list: Need[]; required?: boolean; rows?: boolean; others: Others; i18n: I18n }) {
  const w = i18n.t.coursePage;
  if (list.length === 0) return null;
  const only = rows && list.length === 1 ? list[0] : null;
  const title = list.length === 1 && list[0].need === "one" && (only || required) ? (required ? w.requiresOne : w.recommendsOne) : required ? w.requires : w.recommends;
  return (
    <div className={`flex flex-col ${rows ? "gap-2" : "border-t pt-4"}`}>
      <div>
        <h3 className="text-detail font-semibold">{title}</h3>
        {only?.need === "all" && <p className="text-detail text-muted-foreground">{w.need.all}</p>}
      </div>
      {only ? (
        <>
          <CourseLinks codes={only.codes} others={others} i18n={i18n} />
          <Passed codes={only.codes} text={w.passed} />
        </>
      ) : (
        <ul className={rows ? undefined : "-mb-3"}>
          {list.map((need) => (
            <NeedRow key={need.codes.join()} need={need} line={rows ? undefined : "not-first:border-t"} others={others} i18n={i18n} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** DTU's own sentence about what you should know, with the codes in it as links. It is theirs: we did not check it. */
function Words({ text, others, i18n }: { text: string; others: Others; i18n: I18n }) {
  return (
    <Quote from={i18n.t.coursePage.dtuWords}>
      {splitCodes(text).map((piece, i) =>
        i % 2 && !(others && !others.has(piece)) ? (
          <TextLink key={i} prefetch={false} href={i18n.href(`/course/${piece}`)} kind="underlined">
            {piece}
          </TextLink>
        ) : (
          piece
        ),
      )}
    </Quote>
  );
}

/** Every code this page says something about besides the course itself. */
export function codesOf(c: Course): string[] {
  return [
    ...(c.prerequisites ?? []).flatMap((g) => g.any_of),
    ...(c.prerequisite_hints ?? []).flatMap((h) => splitCodes(h.text_untrusted).filter((_, i) => i % 2)),
    ...(c.unlocks ?? []).map((u) => u.code),
    ...c.point_lock_codes,
    ...(c.replaced_by ?? []),
  ];
}

/** How many courses it opens are shown on the overview. */
const OPENS = 8;

/** The overview's card about what comes before and after. `others` null: the names are on their way. */
export function WhereItFits({ c, others, link, i18n }: { c: Course; others: Others; link: string; i18n: I18n }) {
  const w = i18n.t.coursePage;
  const { required, recommended, words } = beforeCourse(c);
  const opens = [...new Set((c.unlocks ?? []).map((u) => u.code))];
  const nothing = required.length + recommended.length + opens.length === 0 && !words;
  return (
    <Card id="where-it-fits" title={w.fits} className="max-lg:hidden" side={<Go href={link}>{w.tabs.prerequisites}</Go>}>
      {nothing && <p className="text-body text-muted-foreground">{w.noPrereq}</p>}
      <Needs list={required} required rows others={others} i18n={i18n} />
      <Needs list={recommended} rows others={others} i18n={i18n} />
      {required.length + recommended.length === 0 && words && <Words text={words} others={others} i18n={i18n} />}
      {required.length === 0 && recommended.length > 1 && <p className="-mt-3 text-body">{w.withoutThem}</p>}
      {opens.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-detail font-semibold">{w.opens}</h3>
          <CourseLinks codes={opens.slice(0, OPENS)} others={others} i18n={i18n} />
          {opens.length > OPENS && (
            <TextLink href={`${link}#opens`} size="sm" className="self-start">
              {fill(w.seeAll, { n: opens.length })}
            </TextLink>
          )}
        </div>
      )}
    </Card>
  );
}

/** A link in the corner of a card, with an arrow. */
export const Go = ({ href, children }: { href: string; children: ReactNode }) => (
  <TextLink prefetch={false} href={href} size="sm" endIcon={<ArrowRightIcon aria-hidden strokeWidth={1.75} />}>
    {children}
  </TextLink>
);

/** The tab "Prerequisites". */
export function PrerequisitesTab({ c, others, i18n }: { c: Course; others: Others; i18n: I18n }) {
  const w = i18n.t.coursePage;
  const { required, recommended, words, wordsRequired } = beforeCourse(c);
  const opens = [...new Set((c.unlocks ?? []).map((u) => u.code))];
  const groups = required.length + recommended.length;
  const must = required.length === 1 ? required[0].need : "all";
  return (
    <>
      <Card id="before" title={required.length > 0 ? w.beforeThis : groups > 0 ? w.recommends : w.beforeThis}>
        {required.length > 0 && (
          <Banner tone="problem" title={must === "one" ? w.required.title : must === "this" ? w.required.this : w.required.all}>
            {must === "all" ? w.required.textAll : w.required.text}
          </Banner>
        )}
        {required.length > 0 ? (
          <>
            <Needs list={required} required others={others} i18n={i18n} />
            <Needs list={recommended} others={others} i18n={i18n} />
          </>
        ) : (
          groups > 0 && (
            <ul>
              {recommended.map((need) => (
                <NeedRow key={need.codes.join()} need={need} others={others} i18n={i18n} />
              ))}
            </ul>
          )
        )}
        {words && <Words text={words} others={others} i18n={i18n} />}
        {groups === 0 && !words && (
          <div className="flex flex-col gap-1">
            <p className="text-body font-semibold">{w.noPrereq}</p>
            <p className="text-body text-muted-foreground">{w.noPrereqText}</p>
          </div>
        )}
        {required.length === 0 && !wordsRequired && (groups > 0 || words) && <Banner title={w.onlyRecommended.title}>{w.onlyRecommended.text}</Banner>}
      </Card>
      {opens.length > 0 && (
        <Card id="opens" title={w.opens}>
          <p className="-mt-2 text-body text-muted-foreground">{w.opensText}</p>
          <CourseLinks codes={opens} others={others} i18n={i18n} />
        </Card>
      )}
      {c.point_lock_codes.length > 0 && (
        <Card id="overlaps" title={w.overlaps}>
          <p className="-mt-2 text-body text-muted-foreground">{w.overlapsText}</p>
          <CourseLinks codes={[...new Set(c.point_lock_codes)]} others={others} i18n={i18n} />
        </Card>
      )}
    </>
  );
}
