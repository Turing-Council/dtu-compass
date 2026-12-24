import type { ReactNode } from "react";

/** Room above a heading that an address points at, so the header never covers it. */
export const ANCHOR = "scroll-mt-[calc(var(--header-height)+1.5rem)]";

/** One part of a text page: a heading with its own address (`/privacy#cookies`), its paragraphs, and what belongs to it. */
export function TextSection({ id, title, paras = [], children }: { id: string; title: ReactNode; paras?: readonly string[]; children?: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={`flex flex-col gap-4 ${ANCHOR}`}>
      <div className="flex flex-col gap-2.5">
        <h2 id={`${id}-h`} className="text-section text-balance">
          {title}
        </h2>
        {paras.length > 0 && (
          <div className="flex flex-col gap-5.5 text-body text-secondary-foreground">
            {paras.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}
