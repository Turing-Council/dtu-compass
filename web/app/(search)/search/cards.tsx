import { CourseCard, hitTitle } from "@/components/course-card";
import { CourseRow } from "@/components/course-row";
import { type CourseHit, getLimits, getThresholds } from "@/lib/api/client";
import { mostLike } from "@/lib/discover";
import { fill } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import { CardActions } from "./card-actions";
import { type Found, gradeCounts } from "./data";

/** Courses as cards, drawn on the server (also the next ones: actions.tsx). `named`: they may turn into the course page (T2), for the page's one list. */
export async function Cards({ items, i18n, named }: { items: Found; i18n: I18n; named?: boolean }) {
  const { parts, t } = i18n;
  const [counts, limits, thresholds] = await Promise.all([gradeCounts(items.map((c) => c.code)), getLimits(), getThresholds()]);
  return items.map((c) => {
    const near = "breakdown" in c ? mostLike(c.breakdown) : null;
    return (
      <CourseCard
        key={c.code}
        c={c}
        counts={counts.get(c.code)}
        limits={limits}
        minStudents={thresholds.minShareN}
        labels={parts}
        because={near && fill(t.find.mostLike, { code: near })}
        corner={<CardActions code={c.code} title={hitTitle(c, parts.locale)} periods={c.offered_periods} />}
        transitionName={named}
      />
    );
  });
}

/** The courses that open up, as lines, each with the course on the list it needs. */
export async function UnlockedRows({ items, via, i18n }: { items: CourseHit[]; via: Map<string, string[]>; i18n: I18n }) {
  const { parts, t } = i18n;
  const [limits, thresholds] = await Promise.all([getLimits(), getThresholds()]);
  return items.map((c) => {
    const codes = via.get(c.code) ?? [];
    const list = codes.length > 1 ? fill(t.find.and, { a: codes.slice(0, -1).join(", "), b: codes.at(-1)! }) : codes[0];
    return <CourseRow key={c.code} c={c} limits={limits} minStudents={thresholds.minShareN} labels={parts} because={list && fill(t.find.needs, { codes: list })} />;
  });
}
