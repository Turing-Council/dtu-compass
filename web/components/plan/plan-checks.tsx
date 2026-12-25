"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Signal } from "@/components/signal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Window, WindowFooter } from "@/components/ui/dialog";
import { notAccepted, notNow } from "@/lib/plan-checks";
import type { CheckRow as Row, RowAction } from "@/lib/plan-rows";
import { groupsText } from "@/lib/plan-rows";
import { fill, plural } from "@/lib/plan-text";
import { CheckRow, FixOption, ShortCheckRow } from "./check-row";
import { useOpenPlan, usePlannerState } from "./planner-context";
import { actionKey, type CheckRows } from "./use-check-rows";

const LINK = "hit-pad min-h-6 rounded-xs text-detail font-semibold text-link underline-offset-4 hover:underline";
const MOST = 4; // rows before "Show all"
const TONE = { problem: "bad", warning: "warning", tip: "good" } as const;

/** On a finding that stands by itself, while the server can't check the plan: from when it is. */
function LastCheck({ from }: { from: string | null }) {
  const { s } = usePlannerState();
  return from && <p className="text-detail text-muted-foreground">{fill(s.lastCheck, { when: from })}</p>;
}

/** The server can't check the plan. `old`: from when the findings are. The row goes when it can again: the focus of its button goes to the title of the checks, not lost with it. */
function CantCheck({ old }: { old: string | null }) {
  const { s, check, checkAgain, connected } = usePlannerState();
  const again = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = again.current;
    return () => {
      const title = document.getElementById("checks-title");
      if (button !== document.activeElement || !title) return;
      title.focus({ preventScroll: true });
      title.scrollIntoView({ block: "nearest" });
    };
  }, []);
  return (
    <li className="flex flex-wrap items-center gap-3.5 max-lg:pb-3 lg:border-t lg:px-5 lg:py-3.5">
      <Signal kind="warning" />
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
        <p className="text-detail font-semibold lg:text-body">{s.cantCheck}</p>
        <p className="text-detail text-muted-foreground">
          {connected ? s.cantCheckServer : s.cantCheckText} {old}
        </p>
      </div>
      <Button ref={again} variant="secondary" size="sm" loading={check.again} onClick={checkAgain} className="min-w-33">
        {check.again ? s.checking : s.tryAgain}
      </Button>
    </li>
  );
}

/**
 * "Plan checks" (PLAN-05): what the server found, the problems first, each with what can be done about it. One tip shows,
 * the others wait behind a button. On a phone a row is one line and opens a sheet (`onOpen`); what already stands over the
 * page there (`above`) is left out. `mine`: the plan can be changed.
 */
export function PlanChecks({ checks, wide, mine, above = [], onOpen }: { checks: CheckRows; wide: boolean; mine: boolean; above?: Row[]; onOpen: (row: Row) => void }) {
  const { s, locale, check, sharedKey } = usePlannerState();
  const { plan } = useOpenPlan();
  const [allTips, setAllTips] = useState(false);
  const [all, setAll] = useState(false);
  const rows = checks.rows.filter((r) => !above.some((x) => x.key === r.key));
  const main = rows.filter((r) => r.kind !== "tip");
  const tips = rows.filter((r) => r.kind === "tip");
  const shownMain = all || main.length <= MOST ? main : main.slice(0, MOST);
  const shownTips = allTips ? tips : tips.slice(0, 1);
  const hidden = tips.length - shownTips.length;
  const tags = (["problem", "warning", "tip"] as const).map((kind) => ({ kind, n: kind === "tip" ? shownTips.length : main.filter((r) => r.kind === kind).length })).filter((x) => x.n);
  const failed = notNow(check);
  const { from } = checks;
  const old = from && [fill(checks.rows.length ? s.lastCheckFound : s.lastCheckClean, { when: from }), check.key !== sharedKey && s.lastCheckChanged].filter(Boolean).join(" ");
  const invalid = check.state === "invalid";
  const Item = wide ? CheckRow : ShortCheckRow;

  const row = (r: Row) => (wide ? <CheckRow key={r.key} data-check={r.key} kind={r.kind} title={r.title} text={r.text}>{mine && r.actions.length > 0 && r.actions.map((a, n) => checks.button(r, a, { n }))}</CheckRow> : <ShortCheckRow key={r.key} data-check={r.key} kind={r.kind} title={r.title} onOpen={() => onOpen(r)} />);
  const toggles = (
    <>
      {hidden > 0 && (
        <button type="button" className={LINK} onClick={() => setAllTips(true)}>
          {plural(s, "showTips", hidden)}
        </button>
      )}
      {allTips && tips.length > 1 && (
        <button type="button" className={LINK} onClick={() => setAllTips(false)}>
          {s.hideTips}
        </button>
      )}
    </>
  );
  const more = shownMain.length < main.length && (
    <button type="button" className={LINK} onClick={() => setAll(true)}>
      {fill(s.showChecks, { n: main.length })}
    </button>
  );
  const undo = (groups: string[]) =>
    wide ? (
      <Button variant="secondary" size="sm" onClick={() => checks.undoTaken(groups)}>
        {s.undo}
      </Button>
    ) : (
      <button type="button" className={LINK} onClick={() => checks.undoTaken(groups)}>
        {s.undo}
      </button>
    );

  return (
    <section aria-labelledby="checks-title" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5 lg:px-5">
        <h2 id="checks-title" tabIndex={-1} className="scroll-mt-4 rounded-xs text-card-title outline-offset-4">
          {s.checksTitle}
        </h2>
        <p role="status" className="flex flex-wrap items-center gap-2">
          {tags.map(({ kind, n }) => (
            <Badge key={kind} tone={TONE[kind]}>
              {kind === "problem" ? plural(s, "problems", n) : kind === "warning" ? plural(s, "warnings", n) : plural(s, "tips", n)}
            </Badge>
          ))}
          {!check.result && !failed && !invalid && <span className="text-detail text-muted-foreground">{s.checkingPlan}</span>}
          {(failed || invalid) && !check.result && <Badge>{s.notChecked}</Badge>}
          {from && <span className="sr-only">{fill(s.lastCheck, { when: from })}</span>}
        </p>
        <div className="ml-auto flex gap-4 max-lg:hidden">{wide && toggles}</div>
      </div>
      <ul className="max-lg:px-4 max-lg:pb-2">
        {failed && <CantCheck old={old} />}
        {invalid && <Item kind="warning" title={wide ? s.cantCheckThis : `${s.cantCheckThis}. ${s[notAccepted(plan)]}`} text={s[notAccepted(plan)]} />}
        {check.result && !main.length && !above.length && !failed && <Item kind="good" title={s.noProblems} text={s.noProblemsText} />}
        {shownMain.map(row)}
        {more && <li className="flex min-h-11 items-center lg:border-t lg:px-5">{more}</li>}
        {checks.just.map(({ code, groups }) => (
          <Item key={code} data-check={`taken ${code}`} kind="good" title={fill(groups.length === 1 ? s.c_taken1 : s.c_takenN, { codes: groupsText(groups.map((g) => g.split("|")), s, locale) })} text={fill(s.c_takenText, { code })} {...(wide ? { children: undo(groups) } : { action: undo(groups) })} />
        ))}
        {shownTips.map(row)}
        {check.result?.truncated && <li className="text-detail text-muted-foreground lg:border-t lg:px-5 lg:py-3.5">{s.checksCut}</li>}
        {!wide && (hidden > 0 || allTips) && tips.length > 1 && <li className="flex min-h-11 items-center">{toggles}</li>}
      </ul>
    </section>
  );
}

/** A problem of the semester that shows on a phone, over the page: what it is and the two nearest ways out. */
export function ProblemCard({ row, checks, mine, onOther }: { row: Row; checks: CheckRows; mine: boolean; onOther: () => void }) {
  const { s } = usePlannerState();
  const out = row.fixes ? row.actions.filter((a) => a.kind === "change" && a.icon === "remove").slice(0, 1) : row.actions.slice(0, 2);
  const look = "h-(--control-md) min-w-0 flex-1 px-2";
  return (
    <section aria-label={row.short.title} data-check={row.key} className="overflow-hidden rounded-xl border border-bad bg-card">
      <div className="flex gap-3 bg-bad-surface p-3.5">
        <Signal kind="problem" />
        <div className="flex min-w-0 flex-col gap-0.5 [overflow-wrap:anywhere]">
          <p className="text-body font-semibold">{row.short.title}</p>
          <p className="text-detail">{row.short.text}</p>
          <LastCheck from={checks.from} />
        </div>
      </div>
      {mine && (out.length > 0 || row.fixes) && (
        <div className="flex gap-2 p-3">
          {out.map((a, n) => (
            <Button key={actionKey(a, n)} variant="secondary" className={look} onClick={() => checks.run(row, a)}>
              {a.label}
            </Button>
          ))}
          {row.fixes && (
            <Button variant="secondary" className={look} onClick={onOther}>
              {s.f_other}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/** Every way out of a clash, and a course to find instead. */
function Fixes({ row, checks, onDone }: { row: Row; checks: CheckRows; onDone?: () => void }) {
  const { s, openWindow } = usePlannerState();
  if (!row.fixes) return null;
  const { options, term } = row.fixes;
  return (
    <>
      <div className="-mx-2.5 flex flex-col">
        {options.map(
          (a, n) =>
            a.kind === "change" && (
              <FixOption
                key={actionKey(a, n)}
                icon={a.icon}
                label={a.label}
                detail={a.detail}
                onClick={() => {
                  onDone?.();
                  checks.run(row, a);
                }}
              />
            ),
        )}
      </div>
      <Button
        variant="secondary"
        className="w-full"
        onClick={() => {
          onDone?.();
          openWindow({ kind: "add", term });
        }}
      >
        {s.f_find}
      </Button>
    </>
  );
}

/** The sheet of one finding on a phone: a clash with every way out, anything else with its text and its one button. */
export function CheckSheet({ row, open, onClose, checks, mine }: { row: Row | null; open: boolean; onClose: () => void; checks: CheckRows; mine: boolean }) {
  const { s } = usePlannerState();
  if (!row) return null;
  const state = { kind: "sheet" as const, open, onOpenChange: (next: boolean) => !next && onClose(), closeLabel: s.close };
  if (row.fixes && mine)
    return (
      <Window {...state} title={row.fixes.title} text={row.fixes.text}>
        <Fixes row={row} checks={checks} onDone={onClose} />
      </Window>
    );
  const [first, ...rest]: RowAction[] = mine ? row.actions : [];
  return (
    <Window
      {...state}
      title={plural(s, row.kind === "problem" ? "problems" : row.kind === "warning" ? "warnings" : "tips", 1)}
      footer={
        first && (
          <WindowFooter>
            {checks.button(row, first, { primary: true, onDone: onClose })}
            {rest.map((a, n) => checks.button(row, a, { n: n + 1, onDone: onClose }))}
          </WindowFooter>
        )
      }
    >
      <div className="flex gap-3">
        <Signal kind={row.kind} />
        <div className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
          <p className="text-body font-semibold">{row.title}</p>
          <p className="text-detail text-muted-foreground">{row.text}</p>
        </div>
      </div>
    </Window>
  );
}

/** Beside the timetable: a clash of the week that shows, with every way out. */
export function ClashPanel({ row, checks, mine }: { row: Row; checks: CheckRows; mine: boolean }) {
  return (
    <section data-check={row.key} className="flex flex-col gap-3.5 rounded-xl border bg-card p-4 lg:p-5">
      <div className="flex gap-3">
        <Signal kind="problem" />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-body font-semibold">{row.fixes?.title ?? row.short.title}</h3>
          <p className="text-detail text-muted-foreground">{mine ? (row.fixes?.text ?? row.short.text) : row.short.text}</p>
          <LastCheck from={checks.from} />
        </div>
      </div>
      {mine && <Fixes row={row} checks={checks} />}
    </section>
  );
}
