import type { ReactNode } from "react";
import { OnThisPage } from "@/components/on-this-page";
import { SafeHtml } from "@/components/safe-html";
import { ANCHOR } from "@/components/text-section";
import { SELECT_BOX, SelectArrow } from "@/components/ui/select-box";
import type { Course } from "@/lib/api/client";
import { textLines } from "@/lib/course";
import { fill } from "@/lib/format";
import type { I18n } from "@/lib/i18n";
import { plainText } from "@/lib/plain-text";
import { textLang } from "@/lib/text-lang";
import { Card } from "./card";
import { ExamRows, hasExam, SourceLinks, TeacherRows } from "./facts";
import { ReadMore } from "./read-more";

// How many characters of text stand on one line of the card, and how many lines stay when a text is long.
const WIDE = 80;
const NARROW = 42;
const LONG = 8;

const FIELDS = [
  ["description", "description_untrusted"],
  ["objectives", "objectives_untrusted"],
  ["content", "content_untrusted"],
  ["form", "scope_and_form_untrusted"],
  ["exam", "exam_untrusted"],
  ["remarks", "remarks_untrusted"],
] as const;

/** The tab "Official description": DTU's own text, cleaned (SEC-06). A part without text is left out. */
export function OfficialTab({ c, i18n, report }: { c: Course; i18n: I18n; report: ReactNode }) {
  const w = i18n.t.coursePage;
  const texts = FIELDS.map(([key, field]) => ({ id: `about-${key}`, key, title: w.fields[key], html: c.text?.[field] ?? null })).filter((x) => plainText(x.html));
  const parts = texts.map(({ id, title }) => ({ id, title }));
  return (
    <div className="flex flex-col gap-4">
      {hasExam(c) && (
        <Card id="exam-short" title={w.examShort} className="lg:hidden">
          <ExamRows c={c} i18n={i18n} />
        </Card>
      )}
      {(c.teachers?.length ?? 0) > 0 && (
        <Card id="teachers" title={w.teachers} className="lg:hidden">
          <TeacherRows c={c} i18n={i18n} />
        </Card>
      )}
    <div className="flex flex-col gap-4 lg:flex-row lg:gap-6 lg:max-xl:gap-4">
      {parts.length > 1 && (
        <div className="lg:max-xl:hidden">
          <OnThisPage named parts={parts} title={w.onThisPage} closeLabel={w.close} box={SELECT_BOX} arrow={<SelectArrow />} />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex flex-col gap-7 rounded-xl border bg-card p-4 lg:gap-8 lg:p-6">
          <p className="text-small text-muted-foreground">{texts.length ? w.officialNote : w.officialNone}</p>
          {texts.map(({ id, key, title, html }) => {
            const body = <SafeHtml html={html} lang={textLang(html, i18n.locale)} className="max-w-none text-body text-secondary-foreground [overflow-wrap:anywhere]" />;
            return (
              <section key={id} id={id} aria-labelledby={`${id}-h`} className={`flex flex-col gap-3 ${ANCHOR}`}>
                <h2 id={`${id}-h`} className="font-heading text-section">
                  {title}
                </h2>
                {key === "objectives" ? (
                  body
                ) : (
                  <ReadMore wide={textLines(html!, WIDE) > LONG} narrow={textLines(html!, NARROW) > LONG} text={w.readMore} aria={fill(w.readMoreOf, { title })}>
                    {body}
                  </ReadMore>
                )}
              </section>
            );
          })}
        </div>
        <Card id="sources" title={w.sources} className="lg:hidden">
          <SourceLinks c={c} i18n={i18n} />
        </Card>
        <div className="text-detail text-muted-foreground lg:hidden">{report}</div>
      </div>
    </div>
    </div>
  );
}
