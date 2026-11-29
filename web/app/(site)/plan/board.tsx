"use client";

import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { HALVES, slotCell } from "@/lib/format";
import { addTerms, applyOps, type FixOp, GRADES, isMain, type Item, type LocalPlan, newItemId, ordinal, period, type Plan, semesterOf, type Status, STATUSES, timeline } from "@/lib/plan";
import { type CourseInfo, type Failed, fillTerm, findCourses, type Issue } from "./actions";
import type { Check } from "./planner";
import { BTN, ectsText, fill, HATCH, type Info, itemShares, itemTerms, type S, SELECT } from "./shared";

type Edit = (fn: (p: Plan) => Plan, label: string) => void;
type Ctx = { s: S; locale: "en" | "da"; plan: Plan; info: Info; tn: (t: string) => string; edit: Edit; issuesFor: (id: string) => Issue[]; terms: string[] };
const DOT: Record<Status, string> = { planned: "border border-foreground", enrolled: "bg-ring", passed: "bg-success", failed: "bg-destructive" };

/** Timeline, week grids and the checks panel for one plan. */
export function Board({
  s,
  locale,
  plan,
  local,
  info,
  setInfo,
  check,
  edit,
  setView,
  tn,
}: {
  s: S;
  locale: "en" | "da";
  plan: Plan;
  local: LocalPlan;
  info: Info;
  setInfo: (fn: (i: Info) => Info) => void;
  check: Check;
  edit: Edit;
  setView: (v: Partial<LocalPlan>) => void;
  tn: (t: string) => string;
}) {
  const occupied = plan.items.flatMap((i) => itemTerms(i, info));
  const terms = timeline(plan, occupied, local.until, local.summer);
  const issues = check.result?.issues ?? [];
  const issuesFor = (id: string) => issues.filter((x) => x.item_id === id || x.related.includes(id));
  // ECTS per term: the check's numbers when we have them, otherwise our own sum from the cached course details.
  const ects = new Map<string, number>();
  if (check.result) for (const r of check.result.ects) ects.set(r.term, r.ects);
  else for (const i of plan.items) for (const [t, n] of itemShares(i, info)) ects.set(t, (ects.get(t) ?? 0) + n);
  const total = [...ects.values()].reduce((a, b) => a + b, 0);
  const semesters = [...new Set(terms.map(semesterOf))].map((sem) => terms.filter((t) => semesterOf(t) === sem));
  const ctx: Ctx = { s, locale, plan, info, tn, edit, issuesFor, terms: [...terms, ...[1, 2, 3, 4, 5, 6].map((n) => addTerms(terms.at(-1)!, n)).filter((t) => !/(jul|aug)$/.test(t) || local.summer)] };
  const addInfo = (c: CourseInfo) => setInfo((old) => (old[c.code] ? old : { ...old, [c.code]: c }));

  return (
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-6">
        <p className="label-mono text-muted-foreground">{fill(s.total, { n: ectsText(total, locale) })}</p>
        {semesters.map((group) => (
          <Semester key={group[0]} ctx={ctx} group={group} ects={ects} addInfo={addInfo} />
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={BTN} onClick={() => setView({ until: nextSemesterEnd(terms.at(-1)!) })}>
            + {s.addTerm}
          </button>
          <button type="button" className={BTN} onClick={() => setView({ summer: !local.summer })} aria-pressed={!!local.summer}>
            {local.summer ? s.hideSummer : s.showSummer}
          </button>
        </div>
      </div>
      <Checks ctx={ctx} check={check} ects={ects} />
    </div>
  );
}

/** The 3-week period after the next main term: adding a semester shows its main term and its January or June. */
function nextSemesterEnd(last: string): string {
  let t = addTerms(last, 1);
  while (!isMain(t)) t = addTerms(t, 1);
  return addTerms(t, 1);
}

/** One semester: its main term and its 3-week periods side by side, with the ECTS target and the week grid. */
function Semester({ ctx, group, ects, addInfo }: { ctx: Ctx; group: string[]; ects: Map<string, number>; addInfo: (c: CourseInfo) => void }) {
  const { s, locale, plan, tn } = ctx;
  const [week, setWeek] = useState(false);
  const main = group.find(isMain);
  const sum = group.reduce((a, t) => a + (ects.get(t) ?? 0), 0);
  const off = sum > 0 && Math.abs(sum - plan.ects_target) > 5;
  const headId = useId();
  return (
    <section aria-labelledby={headId} className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b pb-2">
        <h2 id={headId} className="font-semibold">
          {fill(s.semester, { term: tn(group[0]) })}
        </h2>
        <span className="flex items-center gap-2">
          <span aria-hidden className="relative h-1.5 w-24 overflow-hidden rounded-full bg-border">
            <span className={`absolute inset-y-0 left-0 ${off ? "bg-warning" : "bg-success"}`} style={{ width: `${Math.min(100, (sum / plan.ects_target) * 100)}%` }} />
          </span>
          <span className="label-mono tabular-nums">{fill(s.ectsOf, { n: ectsText(sum, locale), target: plan.ects_target })}</span>
        </span>
        {main && (
          <button type="button" className={`${BTN} ml-auto h-8`} aria-expanded={week} onClick={() => setWeek(!week)}>
            {week ? s.hideWeek : s.showWeek}
          </button>
        )}
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 md:[grid-template-columns:var(--cols)]" style={{ "--cols": group.map((t) => (isMain(t) ? "minmax(0,2.4fr)" : "minmax(0,1fr)")).join(" ") } as React.CSSProperties}>
        {group.map((t) => (
          <Term key={t} ctx={ctx} term={t} ects={ects.get(t) ?? 0} addInfo={addInfo} />
        ))}
      </div>
      {week && main && <Week ctx={ctx} group={group} />}
    </section>
  );
}

/** A term's card: its courses (including the parts of multi-period courses), add course and "Fill this term". */
function Term({ ctx, term, ects, addInfo }: { ctx: Ctx; term: string; ects: number; addInfo: (c: CourseInfo) => void }) {
  const { s, locale, plan, info, tn, edit } = ctx;
  const [adding, setAdding] = useState(false);
  const [suggest, setSuggest] = useState<CourseInfo[] | string | null>(null);
  const here = plan.items.filter((i) => itemTerms(i, info).includes(term));
  const main = isMain(term);

  function add(c: CourseInfo) {
    addInfo(c);
    edit((p) => ({ ...p, items: [...p.items, { item_id: newItemId(p), code: c.code, start_term: term, status: "planned" }] }), `+ ${c.code} · ${tn(term)}`);
  }

  async function fillThis() {
    if (!plan.items.length) return setSuggest(s.fillNeedCourses);
    setSuggest(s.checking);
    const busy = here.flatMap((i) => info[i.code]?.slots ?? []);
    const res = await fillTerm(plan, term, busy).catch((): Failed => ({ error: "unavailable" }));
    setSuggest("error" in res ? (res.error === "limited" ? s.limited : s.paused) : res.length ? res : s.fillNone);
  }

  return (
    <div className="flex min-w-0 flex-col rounded-lg border bg-card p-3 text-card-foreground" data-term={term}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="label-mono">{tn(term)}</h3>
        <span className="label-mono tabular-nums text-muted-foreground">{fill(s.ects, { n: ectsText(ects, locale) })}</span>
      </div>
      {here.length === 0 ? (
        <p className="mt-2 text-caption font-normal text-muted-foreground">{s.emptyTerm}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {here.map((i) => (
            <ItemCard key={i.item_id} ctx={ctx} item={i} term={term} />
          ))}
        </ul>
      )}
      <div className="mt-auto flex flex-wrap gap-2 pt-3">
        {adding ? (
          <AddCourse s={s} label={fill(s.addLabel, { term: tn(term) })} onPick={add} onClose={() => setAdding(false)} />
        ) : (
          <button type="button" className={`${BTN} h-8`} onClick={() => setAdding(true)} aria-label={fill(s.addLabel, { term: tn(term) })}>
            + {s.addCourse}
          </button>
        )}
        {main && !adding && (
          <button type="button" className={`${BTN} h-8`} onClick={suggest ? () => setSuggest(null) : fillThis} aria-expanded={!!suggest}>
            {suggest ? s.close : s.fill}
          </button>
        )}
      </div>
      {suggest && (
        <div className="mt-3 border-t pt-3" aria-live="polite">
          {typeof suggest === "string" ? (
            <p className="text-caption font-normal">{suggest}</p>
          ) : (
            <>
              <p className="label-mono text-muted-foreground">{fill(s.fillH, { term: tn(term) })}</p>
              <p className="mt-1 text-caption font-normal text-muted-foreground">{s.fillHint}</p>
              <ul className="mt-2 flex flex-col">
                {suggest.map((c) => (
                  <li key={c.code} className="flex min-h-11 items-center gap-2 border-b last:border-b-0">
                    <span className="label-mono shrink-0">{c.code}</span>
                    <span className="line-clamp-2 min-w-0 flex-1 text-caption font-normal">{c.title}</span>
                    {c.ects != null && <span className="label-mono shrink-0 text-muted-foreground">{ectsText(c.ects, locale)}</span>}
                    <button
                      type="button"
                      className={`${BTN} h-8`}
                      disabled={plan.items.some((x) => x.code === c.code)}
                      onClick={() => add(c)}
                      aria-label={`${s.add} ${c.code}`}
                    >
                      {s.add}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** One course in a term: status, ECTS share, issues; opens to move ("Move to…", no dragging needed), status, grade, remove. */
function ItemCard({ ctx, item, term }: { ctx: Ctx; item: Item; term: string }) {
  const { s, locale, info, tn, edit, issuesFor, terms } = ctx;
  const [open, setOpen] = useState(false);
  const id = useId();
  const c = info[item.code];
  const spanned = itemTerms(item, info);
  const k = spanned.indexOf(term);
  const share = itemShares(item, info).get(term);
  const problems = issuesFor(item.item_id).filter((x) => x.severity !== "info");
  const clash = problems.some((x) => x.code === "schedule_clash" || x.code === "exam_clash");
  const worst = problems.some((x) => x.severity === "error") ? "error" : problems.length ? "warning" : null;
  const offered = (t: string) => !c?.periods.length || c.periods.includes(period(t));

  return (
    <li className={`relative rounded-md border py-2 pr-2.5 ${clash ? "pl-5" : "pl-2.5"} ${item.suggested ? "border-dashed border-foreground/50" : ""} ${item.status === "failed" ? "opacity-70" : ""}`}>
      {/* A clash: a hatched edge plus the word "Clash" below, never colour alone (UX-01). */}
      {clash && <span aria-hidden className="absolute inset-y-0 left-0 w-2.5 rounded-l-md border-r border-destructive" style={HATCH} />}
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex w-full min-w-0 items-start gap-2 text-left" aria-label={`${fill(s.edit, { code: item.code })}${c?.title ? `, ${c.title}` : ""}`}>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="label-mono">{item.code}</span>
            {share != null && <span className="label-mono tabular-nums text-muted-foreground">{ectsText(share, locale)} ECTS</span>}
          </span>
          {c?.title && <span className="mt-0.5 line-clamp-2 block text-caption font-normal [overflow-wrap:anywhere]">{c.title}</span>}
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption font-normal text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className={`size-2 rounded-full ${DOT[item.status]}`} />
              {s[item.status]}
              {item.status === "passed" && item.grade != null && ` · ${item.grade}`}
            </span>
            {item.suggested && <span>{s.suggested}</span>}
            {spanned.length > 1 && k > 0 && <span>{fill(s.continuesFrom, { term: tn(spanned[0]) })}</span>}
            {spanned.length > 1 && k < spanned.length - 1 && <span>{fill(s.continuesIn, { term: tn(spanned[k + 1]) })}</span>}
            {worst && (
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <span aria-hidden className={`size-2 rotate-45 ${worst === "error" ? "bg-destructive" : "bg-warning"}`} />
                {clash ? s.clash : s[worst]}
              </span>
            )}
          </span>
        </span>
        <span aria-hidden className="text-muted-foreground">
          {open ? "−" : "+"}
        </span>
      </button>
      {open && (
        <div id={id} className="mt-2 flex flex-col gap-2 border-t pt-2">
          <label className="flex items-center justify-between gap-2 text-caption">
            {s.moveTo}
            <select
              className={SELECT}
              value={item.start_term}
              onChange={(e) => edit((p) => applyOps(p, [{ type: "update", item_id: item.item_id, start_term: e.target.value }]), `${item.code} → ${tn(e.target.value)}`)}
            >
              {[...new Set([item.start_term, ...terms])].sort((a, b) => ordinal(a) - ordinal(b)).map((t) => (
                <option key={t} value={t}>
                  {tn(t)}
                  {offered(t) ? "" : ` (${s.notOffered})`}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 text-caption">
            {s.status}
            <select className={SELECT} value={item.status} onChange={(e) => edit((p) => patch(p, item.item_id, { status: e.target.value as Status }), `${item.code}: ${s[e.target.value]}`)}>
              {STATUSES.map((st) => (
                <option key={st} value={st}>
                  {s[st]}
                </option>
              ))}
            </select>
          </label>
          {item.status === "passed" && (
            <label className="flex items-center justify-between gap-2 text-caption">
              {s.grade}
              <select
                className={SELECT}
                value={item.grade ?? ""}
                onChange={(e) => edit((p) => patch(p, item.item_id, { grade: e.target.value === "" ? null : Number(e.target.value) }), `${item.code}: ${s.grade}`)}
              >
                <option value="">{s.noGrade}</option>
                {GRADES.map((g) => (
                  <option key={g} value={g}>
                    {g === 0 ? "00" : g === 2 ? "02" : g}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            {item.suggested && (
              <button type="button" className={`${BTN} h-8`} onClick={() => edit((p) => patch(p, item.item_id, { suggested: false }), `${item.code}: ${s.keep}`)}>
                {s.keep}
              </button>
            )}
            <button type="button" className={`${BTN} h-8`} onClick={() => edit((p) => applyOps(p, [{ type: "remove", item_id: item.item_id }]), `− ${item.code}`)}>
              {fill(s.remove, { code: item.code })}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function patch(p: Plan, id: string, change: Partial<Item>): Plan {
  return {
    ...p,
    items: p.items.map((i) => {
      if (i.item_id !== id) return i;
      const next = { ...i, ...change };
      if (next.grade == null || next.status !== "passed") delete next.grade;
      if (!next.suggested) delete next.suggested;
      return next;
    }),
  };
}

/** Search-to-add (search_courses `auto`): the same combobox behaviour as /discover's. */
function AddCourse({ s, label, onPick, onClose }: { s: S; label: string; onPick: (c: CourseInfo) => void; onClose: () => void }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<CourseInfo[] | null>(null);
  const [active, setActive] = useState(0);
  const latest = useRef("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const query = q.trim();
    latest.current = query;
    if (!query) return;
    const timer = setTimeout(async () => {
      const found = await findCourses(query).catch(() => []);
      if (latest.current === query) {
        setOptions(found);
        setActive(0);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [q]);
  const open = q.trim() !== "" && options !== null;
  function pick(c: CourseInfo) {
    onPick(c);
    setQ("");
    setOptions(null);
  }
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      const code = q.trim().toUpperCase();
      const exact = options?.find((c) => c.code === code);
      if (exact) pick(exact);
      else if (open && options[active]) pick(options[active]);
    } else if (e.key === "ArrowDown" && open) {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (e.key === "ArrowUp" && open) {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (open) setOptions(null);
      else onClose();
    }
  }
  return (
    <div className="relative flex w-full items-center gap-2">
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        enterKeyHint="done"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOptions(null);
        }}
        onKeyDown={onKey}
        onBlur={() => setOptions(null)}
        placeholder={s.addPlaceholder}
        className="h-9 w-full min-w-0 rounded-md border border-input bg-card px-2.5 text-caption text-card-foreground placeholder:text-muted-foreground focus-visible:border-ring [&::-webkit-search-cancel-button]:hidden"
      />
      <button type="button" className={`${BTN} h-9`} onClick={onClose}>
        {s.close}
      </button>
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-md border bg-popover py-1 text-popover-foreground">
          {options.length === 0 ? (
            <li role="option" aria-selected={false} aria-disabled className="px-3 py-2 text-caption font-normal text-muted-foreground">
              {s.noMatch}
            </li>
          ) : (
            options.map((c, i) => (
              <li
                key={c.code}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(c)}
                onMouseMove={() => setActive(i)}
                className="flex min-h-11 cursor-pointer items-baseline gap-3 px-3 py-2 aria-selected:bg-accent"
              >
                <span className="label-mono shrink-0">{c.code}</span>
                <span className="min-w-0 text-caption font-normal [overflow-wrap:anywhere]">{c.title}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * PLAN-04: the week of a semester's main term (DTU slots, Mon–Fri × 8–12 / 13–17, plus 18–22 when used) and its
 * 3-week periods as their own lane. A clash is hatched and says "Clash" (UX-01). Phones get a per-day list (UX-02).
 */
function Week({ ctx, group }: { ctx: Ctx; group: string[] }) {
  const { s, plan, info, tn, locale } = ctx;
  const main = group.find(isMain)!;
  const inMain = plan.items.filter((i) => i.status !== "failed" && itemTerms(i, info).includes(main));
  const cells = new Map<string, string[]>();
  const unknown: string[] = [];
  for (const i of inMain) {
    const slots = (info[i.code]?.slots ?? []).map(slotCell).filter((c) => c !== null);
    if (!slots.length) unknown.push(i.code);
    for (const c of slots) {
      const key = `${c.day}-${c.half}`;
      const list = cells.get(key) ?? [];
      if (!list.includes(i.code)) cells.set(key, [...list, i.code]);
    }
  }
  const evening = [...cells.keys()].some((k) => k.endsWith("-2"));
  const halves = evening ? [0, 1, 2] : [0, 1];
  const days = locale === "da" ? ["Man", "Tir", "Ons", "Tor", "Fre"] : ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const time = (h: number) => (h === 2 ? s.evening : HALVES[h]);
  const short = group.filter((t) => !isMain(t));
  const lane = short.map((t) => [t, plan.items.filter((i) => i.status !== "failed" && itemTerms(i, info).includes(t)).map((i) => i.code)] as const);
  const Cell = ({ codes }: { codes: string[] }) => (
    <>
      {codes.join(", ")}
      {codes.length > 1 && <span className="block font-semibold">{s.clash}</span>}
    </>
  );
  return (
    <div className="mt-3 rounded-lg border p-3">
      <p className="label-mono text-muted-foreground">{fill(s.weekH, { term: tn(main) })}</p>
      {cells.size === 0 ? (
        <p className="mt-2 text-caption font-normal">{s.weekNone}</p>
      ) : (
        <>
          <table className="mt-2 hidden w-full table-fixed border-separate border-spacing-1 text-center sm:table">
            <thead>
              <tr>
                <td className="w-16" />
                {days.map((d) => (
                  <th key={d} scope="col" className="text-caption font-normal text-muted-foreground">
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {halves.map((h) => (
                <tr key={h}>
                  <th scope="row" className="pr-1 text-right font-mono text-label font-normal tabular-nums text-muted-foreground">
                    {time(h)}
                  </th>
                  {days.map((d, day) => {
                    const codes = cells.get(`${day}-${h}`) ?? [];
                    return (
                      <td
                        key={d}
                        className={`h-12 rounded-sm px-1 font-mono text-label ${codes.length ? (codes.length > 1 ? "border-2 border-destructive" : "bg-primary text-primary-foreground") : "border border-dashed"}`}
                        style={codes.length > 1 ? HATCH : undefined}
                      >
                        <Cell codes={codes} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="mt-2 flex flex-col sm:hidden">
            {days.map((d, day) => {
              const rows = halves.map((h) => [h, cells.get(`${day}-${h}`) ?? []] as const).filter(([, c]) => c.length);
              return (
                <li key={d} className="flex gap-3 border-b py-2 last:border-b-0">
                  <span className="label-mono w-10 shrink-0 text-muted-foreground">{d}</span>
                  <span className="flex min-w-0 flex-col gap-1 text-caption">
                    {rows.length === 0 && <span className="font-normal text-muted-foreground">{s.dayEmpty}</span>}
                    {rows.map(([h, codes]) => (
                      <span key={h} className={`rounded-sm px-1.5 py-0.5 ${codes.length > 1 ? "border-2 border-destructive" : ""}`} style={codes.length > 1 ? HATCH : undefined}>
                        <span className="font-mono tabular-nums">{time(h)}</span> · <span className="font-mono">{codes.join(", ")}</span>
                        {codes.length > 1 && <span className="font-semibold"> · {s.clash}</span>}
                      </span>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {unknown.length > 0 && <p className="mt-2 text-caption font-normal">{fill(s.noSchedule, { codes: unknown.join(", ") })}</p>}
      {short.length > 0 && (
        <div className="mt-3 border-t pt-2">
          <p className="label-mono text-muted-foreground">{s.shortLane}</p>
          <ul className="mt-1 flex flex-col gap-1">
            {lane.map(([t, codes]) => (
              <li key={t} className={`flex flex-wrap gap-x-3 rounded-sm px-1.5 py-1 text-caption ${codes.length > 1 ? "border-2 border-destructive" : ""}`} style={codes.length > 1 ? HATCH : undefined}>
                <span className="label-mono w-28 text-muted-foreground">{tn(t)}</span>
                <span className="font-mono">{codes.join(", ") || "—"}</span>
                {codes.length > 1 && <span className="font-semibold">{s.clash}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** PLAN-05: the issues grouped by term, in plain language, each with a one-click fix applying its fix_ops (one undo step). */
function Checks({ ctx, check, ects }: { ctx: Ctx; check: Check; ects: Map<string, number> }) {
  const { s, plan, info, tn, edit, locale } = ctx;
  const code = (id: string | null) => plan.items.find((i) => i.item_id === id)?.code ?? "";
  const issues = check.result?.issues ?? [];
  const groups = new Map<string, Issue[]>();
  for (const i of issues) {
    const key = i.term ?? plan.items.find((x) => x.item_id === i.item_id)?.start_term ?? "";
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const order = [...groups.keys()].sort((a, b) => (a ? ordinal(a) : Infinity) - (b ? ordinal(b) : Infinity));
  const status =
    check.state === "paused" ? s.paused : check.state === "offline" ? s.offline : check.state === "limited" ? s.limited : check.state === "busy" && !check.result ? s.checking : null;
  const problems = issues.filter((i) => i.severity !== "info").length;

  function text(i: Issue): string {
    const semester = i.term ? [...ects].filter(([t]) => semesterOf(t) === semesterOf(i.term!)).reduce((a, [, n]) => a + n, 0) : 0;
    return fill(s[`i_${i.code}`] ?? s.i_other, {
      code: code(i.item_id),
      other: i.related.map(code).filter(Boolean).join(", "),
      term: i.term ? tn(i.term) : "",
      n: ectsText(semester, locale),
      target: plan.ects_target,
    });
  }
  function fixLabel(ops: FixOp[]): string {
    return ops
      .map((o) =>
        o.type === "update"
          ? fill(s.fixMove, { code: code(o.item_id ?? null), term: tn(o.start_term ?? "") })
          : o.type === "remove"
            ? fill(s.fixRemove, { code: code(o.item_id ?? null) })
            : fill(s.fixAdd, { code: o.code ?? "", term: tn(o.start_term ?? "") }),
      )
      .join(" · ");
  }

  return (
    <aside aria-labelledby="checks-h" className="order-first min-w-0 lg:sticky lg:top-4 lg:order-none lg:self-start">
      <div className="flex items-baseline justify-between gap-2 border-b pb-2">
        <h2 id="checks-h" className="font-semibold">
          {s.checksH}
        </h2>
        <span className="label-mono text-muted-foreground" aria-live="polite">
          {check.state === "busy" ? s.checking : problems ? fill(s.issueCount, { n: problems }) : ""}
        </span>
      </div>
      {status && <p className="mt-3 rounded-md border border-dashed px-3 py-2 text-caption font-normal">{status}</p>}
      {check.result && problems === 0 && <p className="mt-3 text-caption font-normal">{s.allClear}</p>}
      {check.result?.truncated && <p className="mt-3 text-caption font-normal">{s.truncated}</p>}
      <div className={`mt-3 flex flex-col gap-4 transition-opacity duration-150 ${check.state === "busy" ? "opacity-60" : ""}`}>
        {order.map((term) => (
          <section key={term || "plan"} aria-label={term ? tn(term) : s.wholePlan}>
            <h3 className="label-mono text-muted-foreground">{term ? tn(term) : s.wholePlan}</h3>
            <ul className="mt-1 flex flex-col gap-2">
              {groups.get(term)!.map((i, n) => (
                <li key={`${i.code}-${i.item_id}-${n}`} className="rounded-md border bg-card px-3 py-2 text-card-foreground">
                  <p className="flex items-start gap-2 text-caption">
                    <span aria-hidden className={`mt-1 size-2 shrink-0 ${i.severity === "error" ? "rotate-45 bg-destructive" : i.severity === "warning" ? "rotate-45 bg-warning" : "rounded-full border border-foreground"}`} />
                    <span className="min-w-0">
                      <span className="font-semibold">{s[i.severity]}: </span>
                      <span className="font-normal [overflow-wrap:anywhere]">{text(i)}</span>
                    </span>
                  </p>
                  {/prereq|point_lock/.test(i.code) && i.message && (
                    <p lang="en" className="mt-1 pl-4 text-caption font-normal text-muted-foreground [overflow-wrap:anywhere]">
                      {i.message}
                    </p>
                  )}
                  {i.fix_ops.length > 0 && (
                    <button
                      type="button"
                      className={`${BTN} mt-2 h-auto min-h-9 py-1 text-left`}
                      onClick={() => edit((p) => applyOps(p, i.fix_ops, Object.fromEntries(Object.values(info).map((c) => [c.code, c.span]))), fixLabel(i.fix_ops))}
                    >
                      {fill(s.applyFix, { what: fixLabel(i.fix_ops) })}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}
