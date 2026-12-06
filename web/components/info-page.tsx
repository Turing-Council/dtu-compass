import Link from "next/link";
import type { ReactNode } from "react";
import type { I18n, Section } from "@/lib/i18n";

/**
 * Shell of the text pages (About, FAQ, How it's calculated, Data, Privacy; ADM-01): one reading column
 * inside the same outer grid as every other page. Server-rendered, no client JS.
 */
export function InfoPage({ eyebrow, title, lead, children }: { eyebrow: string; title: string; lead: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 md:py-14">
      <div className="max-w-3xl">
        <p className="label-mono text-muted-foreground">{eyebrow}</p>
        <h1 className="mt-3 text-h1 text-balance">{title}</h1>
        <p className="mt-4 max-w-[70ch] text-muted-foreground">{lead}</p>
        {/* Long text sits on an opaque card, never on glass (DESIGN.md); the first block drops its own top rule and gap. */}
        <div className="mt-10 rounded-lg border bg-card p-6 sm:p-10 [&>:first-child]:mt-0 [&>:first-child]:border-t-0 [&>:first-child]:pt-0 [&_:is(p,li,dd)]:max-w-[70ch]">
          {children}
        </div>
      </div>
    </div>
  );
}

/** Headed sections: paragraphs, then an optional bullet list. `id` makes each one linkable (`/methodology#grades`). */
export function Sections({ sections }: { sections: Section[] }) {
  return (
    <>
      {sections.map((s) => (
        <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="mt-12 scroll-mt-4 border-t pt-6">
          <h2 id={`${s.id}-h`} className="text-h2">
            {s.title}
          </h2>
          <div className="mt-4 flex flex-col gap-4 text-muted-foreground">
            {s.paras.map((p) => (
              <p key={p}>{p}</p>
            ))}
            {s.list && (
              <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-muted-foreground">
                {s.list.map((li) => {
                  // "Average grade = Σ(…)", "Hidden: …": the term before the first " = " or ": " leads the item.
                  const m = /^(.{2,40}?)( = |: )([\s\S]*)$/.exec(li);
                  return (
                    <li key={li}>
                      {m ? (
                        <>
                          <b className="font-medium text-foreground">{m[1]}</b>
                          {m[2]}
                          {m[3]}
                        </>
                      ) : (
                        li
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      ))}
    </>
  );
}

const PAGES = ["about", "faq", "methodology", "data", "privacy"] as const;

/** "See also": links to the other text pages, minus the current one. */
export function SeeAlso({ current, i18n }: { current: (typeof PAGES)[number]; i18n: I18n }) {
  const { t, href } = i18n;
  return (
    <nav aria-labelledby="see-also-h" className="mt-12 border-t pt-6">
      <h2 id="see-also-h" className="label-mono text-muted-foreground">
        {t.info.seeAlso}
      </h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {PAGES.filter((p) => p !== current).map((p) => (
          <li key={p}>
            <Link href={href(`/${p}`)} className="inline-flex min-h-11 items-center rounded-full border border-border-strong bg-glass px-4 text-caption font-medium hover:bg-glass-hover">
              {t.footer.pages[p]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
