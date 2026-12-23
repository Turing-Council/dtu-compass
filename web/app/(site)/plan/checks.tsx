"use client";

import { ChevronDown, Plus } from "lucide-react";
import { useId, useState } from "react";
import { focusItem } from "@/components/plan/card-motion";
import type { Issue } from "./actions";
import { fixChange } from "@/lib/plan-changes";
import { type Check, checkRows, checkStatus } from "@/lib/plan-checks";
import { fill, fixText, issueText } from "@/lib/plan-text";
import { BTN } from "./shared";
import { Ctx, apply } from "./board-context";

/** Severity as a shape and a word, never colour alone (UX-01): a filled diamond, a triangle, a ring. */
export function Marker({ severity }: { severity: Issue["severity"] }) {
  if (severity === "error") return <span aria-hidden className="mt-1 size-2.5 shrink-0 rotate-45 bg-destructive" />;
  if (severity === "warning") return <span aria-hidden className="mt-0.5 size-3 shrink-0 -translate-y-px bg-warning [clip-path:polygon(50%_0,100%_100%,0_100%)]" />;
  return <span aria-hidden className="mt-1 size-2.5 shrink-0 rounded-full border border-foreground" />;
}

/**
 * PLAN-05: the issues grouped by term with counts (a long group starts folded), in plain language. Each names its
 * course with a link to the card and offers "Apply fix" (the issue's fix_ops, one undo step), only on fresh results.
 */
export function Checks({ ctx, check, id, open, setOpen }: { ctx: Ctx; check: Check; id: string; open: boolean; setOpen: (o: boolean) => void }) {
  const { s, plan, info, tn, locale } = ctx;
  const code = (id: string | null) => plan.items.find((i) => i.item_id === id)?.code ?? "";
  const { groups, problems } = checkRows(check.result, plan);
  const { fresh, stale, status } = checkStatus(check);

  function fix(i: Issue) {
    const change = fixChange(s, tn, plan, info, i);
    if (change.moved) ctx.aim({ item: change.moved });
    apply(ctx, change);
  }

  return (
    <aside id={id} data-tour="plan-checks" data-checks aria-labelledby="checks-h" className="edge-fade-y min-w-0 scroll-mt-16 transition-opacity duration-150 md:order-first lg:sticky lg:top-4 lg:order-none lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto">
      {/* Below lg the checks sit above the board: one line with the count, the list on demand (I-5). */}
      <h2 className="lg:hidden">
        <button type="button" aria-expanded={open} aria-controls={`${id}-list`} onClick={() => setOpen(!open)} className="tactile-card flex min-h-11 w-full items-center gap-2 border-b text-left select-none">
          <span className="mr-auto font-semibold">{s.checksH}</span>
          <span className="label-mono tabular-nums text-muted-foreground">
            {check.state === "busy" ? s.checking : problems ? fill(s.issueCount, { n: problems }) : check.result ? s.checksClear : ""}
          </span>
          <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground transition-[rotate,translate] duration-150 ${open ? "-translate-y-px rotate-180" : "translate-y-px"}`} />
        </button>
      </h2>
      <div className="flex items-baseline justify-between gap-2 border-b pb-2 max-lg:hidden">
        <h2 id="checks-h" className="font-semibold">
          {s.checksH}
        </h2>
        <span className="label-mono tabular-nums text-muted-foreground" aria-live="polite">
          {check.state === "busy" ? s.checking : problems ? fill(s.issueCount, { n: problems }) : ""}
        </span>
      </div>
      {check.state === "busy" && !check.result ? (
        // The first check: rows of an issue's height while it runs (T15). The header line says "Checking…".
        <div aria-hidden className="mt-3 flex flex-col gap-3">
          {[0, 1].map((n) => (
            <div key={n} className="flex h-20 flex-col gap-2 rounded-lg border px-3 py-2">
              <span className="skeleton h-4 w-4/5" />
              <span className="skeleton mt-auto ml-4 h-7 w-28 rounded-full" />
            </div>
          ))}
        </div>
      ) : (
        status && <p className="mt-3 rounded-md border border-dashed px-3 py-2 text-caption font-normal">{s[status]}</p>
      )}
      {stale && <p className="mt-2 text-caption font-normal">{s.stale}</p>}
      <div id={`${id}-list`} className={open ? "" : "max-lg:hidden"}>
      {check.result && problems === 0 && !stale && <p className="mt-3 text-caption font-normal">{s.allClear}</p>}
      {check.result?.truncated && <p className="mt-3 text-caption font-normal">{s.truncated}</p>}
      <div className={`mt-3 flex flex-col gap-3 transition-opacity duration-150 ${fresh ? "" : "opacity-80"}`}>
        {groups.map(({ term, issues }) => (
          <Group key={term || "plan"} title={term ? tn(term) : s.wholePlan} count={issues.length}>
            {issues.map((i, n) => (
              <li key={`${i.code}-${i.item_id}-${n}`} className="rounded-lg border bg-glass px-3 py-2">
                <p className="flex items-start gap-2 text-caption">
                  <Marker severity={i.severity} />
                  <span className="min-w-0">
                    <span className="font-semibold">{s[i.severity]}: </span>
                    <span className="font-normal [overflow-wrap:anywhere]">{issueText(s, locale, tn, i)}</span>
                  </span>
                </p>
                <div className="mt-2 flex flex-wrap gap-2 pl-4">
                  {i.item_id && code(i.item_id) && (
                    <button type="button" className="inline-flex min-h-9 items-center text-caption text-link underline max-md:min-h-11 pointer-coarse:min-h-11" onClick={() => {
                        const at = plan.items.find((x) => x.item_id === i.item_id)?.start_term;
                        if (at) ctx.reveal(at);
                        requestAnimationFrame(() => focusItem(i.item_id!));
                      }}>
                      {fill(s.showItem, { code: code(i.item_id) })}
                    </button>
                  )}
                  {i.fix_ops.length > 0 && (
                    <button type="button" className={`${BTN} h-auto min-h-9 py-1 text-left pointer-coarse:min-h-11`} disabled={!fresh} onClick={() => fix(i)}>
                      {fill(s.applyFix, { what: fixText(s, tn, code, i.fix_ops) })}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </Group>
        ))}
      </div>
      </div>
    </aside>
  );
}

/** A term's issues: open when there are a few, folded when there are many. */
function Group({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(count <= 4);
  const id = useId();
  return (
    <section aria-label={title}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="tactile-card flex min-h-9 w-full items-center justify-between gap-2 text-left max-md:min-h-11 pointer-coarse:min-h-11">
          <span className="label-mono text-muted-foreground">{title}</span>
          <span className="label-mono inline-flex items-center gap-1.5 tabular-nums">
            {count} <Plus aria-hidden className={`size-3.5 transition-[rotate] duration-200 ${open ? "rotate-45" : ""}`} />
          </span>
        </button>
      </h3>
      {open && (
        <ul id={id} className="mt-1 flex flex-col gap-2">
          {children}
        </ul>
      )}
    </section>
  );
}
