"use client";

import { Search } from "lucide-react";
import { type MouseEvent, useEffect, useId, useRef, useState } from "react";
import { ConfirmCheck } from "@/components/motion/confirm-check";
import { buttonVariants } from "@/components/ui/button-variants";
import { ects } from "@/lib/format";
import { type CategoryProgress, categoryName, type CodeStatus, FOLD_AFTER, filterCodes, type GroupProgress, groupRule, httpsUrl, type Requirements, say } from "@/lib/programme";
import { FIELD, termName } from "./shared";

/**
 * What the programme requires and how far the plan has got (PLAN-13): one section per category, a rule badge per group
 * built from its fields, a chip per course (passed, in plan, or `+ Plan`), and "Check yourself" for what we can't check.
 * Presentational: `status` (code → passed | planned), `titles` and `onAdd` come from the planner. Notes are untrusted
 * text (SEC-06), rendered as plain text only.
 */
export function RequirementsPanel({
  req,
  s,
  locale,
  titles,
  status,
  onAdd,
}: {
  req: Requirements;
  s: Record<string, string>;
  locale: "en" | "da";
  titles: Record<string, string>;
  status: CodeStatus;
  onAdd: (code: string) => void;
}) {
  const id = useId();
  const source = httpsUrl(req.source_url);
  const spec = httpsUrl(req.spec_url);
  return (
    <div className="flex flex-col gap-8">
      {req.categories.map((c) => (
        <section key={c.kind} aria-labelledby={`${id}-${c.kind}`}>
          <h3 id={`${id}-${c.kind}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b pb-2">
            <span className="flex items-center gap-2 text-body font-medium">
              <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: `var(--cat-${c.kind})` }} />
              {categoryName(s, c)}
            </span>
            <span className="font-mono text-label tabular-nums text-muted-foreground">
              {ects(c.planned_ects, locale)} / {ects(c.required_ects, locale)} ECTS
            </span>
          </h3>
          {c.groups.length === 0 && c.kind === "thesis" && <p className="mt-3 text-caption text-muted-foreground">{s.prog_notPlaced}</p>}
          <ul className="divide-y">
            {/* What is still to do comes first. */}
            {[...c.groups].sort((a, b) => Number(a.met) - Number(b.met)).map((g) => (
              <Group key={g.id} cat={c} g={g} s={s} locale={locale} titles={titles} status={status} onAdd={onAdd} />
            ))}
          </ul>
        </section>
      ))}
      {req.not_counted.length > 0 && <p className="text-caption text-muted-foreground">{say(s, "prog_notCounted", { codes: req.not_counted.join(", ") })}</p>}
      {req.notes_untrusted.length > 0 && (
        <section aria-labelledby={`${id}-notes`}>
          <h3 id={`${id}-notes`} className="border-b pb-2 text-body font-medium">
            {s.prog_notesH}
          </h3>
          <p className="mt-3 text-caption text-muted-foreground">{s.prog_notesLead}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-caption">
            {req.notes_untrusted.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-caption text-muted-foreground">
        {say(s, "prog_rulesFrom", { intake: termName(req.intake, locale) })}
        {source && (
          <>
            {" "}
            <a className="text-link underline underline-offset-4 hover:no-underline" href={source} target="_blank" rel="noopener noreferrer">
              {s.prog_linkSource}
            </a>
          </>
        )}
        {spec && (
          <>
            {" · "}
            <a className="text-link underline underline-offset-4 hover:no-underline" href={spec} target="_blank" rel="noopener noreferrer">
              {s.prog_linkSpec}
            </a>
          </>
        )}
      </p>
    </div>
  );
}

function Group({ cat, g, s, locale, titles, status, onAdd }: { cat: CategoryProgress; g: GroupProgress; s: Record<string, string>; locale: string; titles: Record<string, string>; status: CodeStatus; onAdd: (code: string) => void }) {
  const [q, setQ] = useState("");
  // The filter field unrolls from the "Show n courses" link's width when a pointer opens the list (T18); from the
  // keyboard, or with reduced motion, it is just there. WAAPI, once per open.
  const unroll = useRef(0);
  const field = useRef<HTMLSpanElement>(null);
  const toggled = (open: boolean) => {
    const w = unroll.current;
    unroll.current = 0;
    if (!open || !w || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    field.current?.animate?.({ clipPath: [`inset(0 calc(100% - ${w}px) 0 0 round 4px)`, "inset(0 0 0 0 round 4px)"] }, { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
  };
  const { rule, progress } = groupRule(cat, g, s, locale);
  const long = g.codes.length > FOLD_AFTER;
  const shown = filterCodes(g.codes, q, titles);
  const list = (
    <ul className="mt-2 flex flex-wrap gap-2">
      {shown.map((code) => (
        <Chip key={code} code={code} title={titles[code]} state={status[code]} s={s} onAdd={onAdd} />
      ))}
      {shown.length === 0 && <li className="text-caption text-muted-foreground">{s.prog_noMatch}</li>}
    </ul>
  );
  const count = q.trim() ? (shown.length === 0 ? s.prog_noMatch : say(s, "prog_matches", { n: shown.length })) : "";
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-caption font-medium">{g.label}</span>
        <span className="rounded-md border border-border-strong px-2 py-0.5 font-mono text-label text-muted-foreground">{rule}</span>
        <span className="font-mono text-label tabular-nums text-muted-foreground">{progress}</span>
        <span className="text-caption">{g.met ? s.prog_met : s.prog_notMet}</span>
      </div>
      {g.codes.length === 0 ? (
        <p className="mt-2 text-caption text-muted-foreground">{s.prog_noList}</p>
      ) : long ? (
        <details className="mt-2" onToggle={(e) => toggled(e.currentTarget.open)}>
          <summary
            className="w-fit cursor-pointer py-1 text-caption text-link underline underline-offset-4 max-md:min-h-11 max-md:py-2.5 pointer-coarse:min-h-11"
            onClick={(e: MouseEvent<HTMLElement>) => (unroll.current = e.detail > 0 ? e.currentTarget.offsetWidth : 0)}
          >
            {say(s, "prog_show", { n: g.codes.length })}
          </summary>
          <label className="mt-2 flex flex-col gap-1.5">
            <span className="text-caption">{s.prog_filter}</span>
            <span ref={field} className="relative block max-w-sm">
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.prog_filterPlaceholder} className={`${FIELD} pl-9 max-md:text-base`} />
            </span>
          </label>
          <p aria-live="polite" className="mt-2 text-caption text-muted-foreground empty:hidden">
            {count}
          </p>
          {list}
        </details>
      ) : (
        list
      )}
    </li>
  );
}

function Chip({ code, title, state, s, onAdd }: { code: string; title?: string; state?: "passed" | "planned"; s: Record<string, string>; onAdd: (code: string) => void }) {
  // "+ Plan" turns into the state text and the button is gone: focus moves to the chip, which then reads "… in plan".
  const li = useRef<HTMLLIElement>(null);
  const clicked = useRef(false);
  // The chip pulses once with a drawn check when this "+ Plan" put it in the plan (T1); chips already in plan show it still.
  const [pulse, setPulse] = useState(false);
  useEffect(() => {
    if (!state || !clicked.current) return;
    clicked.current = false;
    setPulse(true);
    li.current?.focus();
  }, [state]);
  return (
    <li ref={li} tabIndex={-1} data-done={state ? (pulse ? "" : "still") : undefined} className="confirm-host flex max-w-full items-center gap-2 rounded-md border px-2 py-1 text-caption">
      <span className="font-mono text-label">{code}</span>
      {title && <span className="min-w-0 truncate text-muted-foreground">{title}</span>}
      {!state ? (
        <button type="button" className={`${buttonVariants({ variant: "secondary", size: "xs" })} max-md:min-h-11`} aria-label={say(s, "prog_planAria", { course: title ? `${code} ${title}` : code })} onClick={() => {
            clicked.current = true;
            onAdd(code);
          }}>
          {s.prog_plan}
        </button>
      ) : (
        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-label uppercase">
          <ConfirmCheck className="size-3.5" />
          {state === "passed" ? s.prog_passed : s.prog_inPlan}
        </span>
      )}
    </li>
  );
}
