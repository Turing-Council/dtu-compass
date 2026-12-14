"use client";

import { useId, useState } from "react";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  type CategoryProgress,
  categoryName,
  type CodeStatus,
  chipState,
  filterCodes,
  folds,
  type GroupProgress,
  groupRule,
  httpsUrl,
  num,
  type Requirements,
  say,
} from "@/lib/programme";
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
              {num(c.planned_ects, locale)} / {num(c.required_ects, locale)} ECTS
            </span>
          </h3>
          {c.groups.length === 0 && c.kind === "thesis" && <p className="mt-3 text-caption text-muted-foreground">{s.prog_notPlaced}</p>}
          <ul className="divide-y">
            {c.groups.map((g) => (
              <Group key={g.id} cat={c} g={g} s={s} locale={locale} titles={titles} status={status} onAdd={onAdd} />
            ))}
          </ul>
        </section>
      ))}
      {req.not_counted.length > 0 && <p className="text-caption text-muted-foreground">{say(s, { key: "prog_notCounted", vars: { codes: req.not_counted.join(", ") } })}</p>}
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
        {say(s, { key: "prog_rulesFrom", vars: { intake: termName(req.intake, locale) } })}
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
  const { rule, progress } = groupRule(cat, g, locale);
  const long = folds(g.codes);
  const shown = filterCodes(g.codes, q, titles);
  const list = (
    <ul className="mt-2 flex flex-wrap gap-2">
      {shown.map((code) => (
        <Chip key={code} code={code} title={titles[code]} state={chipState(code, status)} s={s} onAdd={onAdd} />
      ))}
      {shown.length === 0 && <li className="text-caption text-muted-foreground">{s.prog_noMatch}</li>}
    </ul>
  );
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-caption font-medium">{g.label}</span>
        <span className="rounded-md border border-border-strong px-2 py-0.5 font-mono text-label text-muted-foreground">{say(s, rule)}</span>
        <span className="font-mono text-label tabular-nums text-muted-foreground">{say(s, progress)}</span>
        <span className="text-caption">{g.met ? s.prog_met : s.prog_notMet}</span>
      </div>
      {g.codes.length === 0 ? (
        <p className="mt-2 text-caption text-muted-foreground">{s.prog_noList}</p>
      ) : long ? (
        <details className="mt-2">
          <summary className="cursor-pointer py-1 text-caption text-link underline underline-offset-4 max-md:min-h-11 max-md:py-2.5">{say(s, { key: "prog_show", vars: { n: g.codes.length } })}</summary>
          <label className="mt-2 flex flex-col gap-1.5">
            <span className="text-caption">{s.prog_filter}</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.prog_filterPlaceholder} className={`${FIELD} max-w-sm max-md:text-base`} />
          </label>
          {list}
        </details>
      ) : (
        list
      )}
    </li>
  );
}

function Chip({ code, title, state, s, onAdd }: { code: string; title?: string; state: "passed" | "planned" | "none"; s: Record<string, string>; onAdd: (code: string) => void }) {
  return (
    <li className="flex max-w-full items-center gap-2 rounded-md border px-2 py-1 text-caption">
      <span className="font-mono text-label">{code}</span>
      {title && <span className="min-w-0 truncate text-muted-foreground">{title}</span>}
      {state === "none" ? (
        <button type="button" className={`${buttonVariants({ variant: "secondary", size: "xs" })} max-md:min-h-11`} aria-label={say(s, { key: "prog_planAria", vars: { code } })} onClick={() => onAdd(code)}>
          {s.prog_plan}
        </button>
      ) : (
        <span className="shrink-0 font-mono text-label uppercase">{state === "passed" ? s.prog_passed : s.prog_inPlan}</span>
      )}
    </li>
  );
}
