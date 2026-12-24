"use client";

import { ArrowLeft, CalendarPlus, Share } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { AssistantLauncher, type AssistantStrings } from "@/components/assistant-launcher";
import { useMedia, WIDE } from "@/components/motion/use-media";
import { aimFocus, planName } from "@/components/plan/focus";
import { ItemMenu, ThesisMenu } from "@/components/plan/item-menu";
import { CourseItem } from "@/components/plan/course-item";
import { PartsWindow } from "@/components/plan/parts-window";
import { CheckSheet, ClashPanel, PlanChecks, ProblemCard } from "@/components/plan/plan-checks";
import { PlanHead, PlanName } from "@/components/plan/plan-head";
import { PlanItem } from "@/components/plan/plan-item";
import { PlanMessages } from "@/components/plan/plan-messages";
import { type OwnPlan, PlanSemesters } from "@/components/plan/plan-semesters";
import { PlannerProvider, useOpenPlan, usePlannerState } from "@/components/plan/planner-context";
import { PlansMenu } from "@/components/plan/plans-menu";
import { SaveStatus } from "@/components/plan/save-status";
import { type SemesterTab, SemesterTabs } from "@/components/plan/semester-tabs";
import { Timetable } from "@/components/plan/timetable";
import { useCheckRows } from "@/components/plan/use-check-rows";
import { useDrag } from "@/components/plan/use-drag";
import type { PlanView } from "@/components/plan/use-place";
import { usePlanTerms } from "@/components/plan/use-plan-terms";
import { usePlanner } from "@/components/plan/use-planner";
import { downloadPlan } from "@/components/plan/use-share";
import { PlanWindows } from "@/components/plan/windows";
import { Signal } from "@/components/signal";
import { Skeleton } from "@/components/skeleton";
import { Toaster } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isMain, type Plan, semesterOf } from "@/lib/plan";
import { keepChange } from "@/lib/plan-changes";
import type { CheckRow } from "@/lib/plan-rows";
import { ectsText, fill, programmeText, type S, termShort } from "@/lib/plan-text";
import { itemTerms, MAX_SEMESTERS, nextSemesterEnd, semesterEcts, semesterGroups, summary, termStarted } from "@/lib/plan-view";
import { itemCategories, type Programme } from "@/lib/programme";
import { AccountImport } from "./account-import";
import { ImportLink, Start } from "./new-plan";

const PAGE = "mx-auto w-full max-w-360 px-(--gutter)";

/** The planner (PLAN-01…13): provides its state (components/plan/use-planner.ts) to the page and its windows. `mode="import"`: /plan/import. */
export default function Planner({ s, w, a, locale, mode, programmes, onReady }: { s: S; w: S; a?: AssistantStrings; locale: "en" | "da"; mode: "plan" | "import"; programmes: Programme[]; onReady?: () => void }) {
  const state = usePlanner({ s, w, locale, mode, programmes, onReady });
  if (!state) return null; // the loader's shapes stay until here
  return (
    <PlannerProvider value={state}>
      {/* What an action just did; outside every view, so it is still said when the view changes (the last plan deleted). */}
      <p aria-live="polite" className="sr-only">
        {state.said}
      </p>
      {mode === "import" ? <ImportView /> : <PlanView a={a} />}
      <PlanWindows />
      <Toaster label={s.messages} />
    </PlannerProvider>
  );
}

function ImportView() {
  const { s, locale, tn, prefix, full, addPlan } = usePlannerState();
  return <ImportLink s={s} locale={locale} tn={tn} prefix={prefix} full={full} onAdd={addPlan} notes={<PlanMessages />} />;
}

/** /plan. The assistant and the account import keep their places in every view: a conversation and a message survive a switch. */
function PlanView({ a }: { a?: AssistantStrings }) {
  const { s, locale, prefix, tn, programmes, active, plan, account, store, flags, local, full, addPlan, window, closeWindow, courseData } = usePlannerState();
  const empty = !active || !plan || window?.kind === "create";

  // A plan was just added: start from its name.
  const { claimTitle } = usePlannerState();
  const added = useEffectEvent(() => {
    if (claimTitle()) aimFocus(planName);
  });
  useEffect(() => added(), [active?.id]);

  // PLAN-01: a signed-in student chooses, per plan of this browser, to import it into the account or to discard it.
  const accountImport = !flags.frozen && (
    <AccountImport
      s={s}
      signedIn={!!account}
      plans={store.plans}
      onImported={async (id) => {
        if (!account) return;
        await account.loadAccount();
        if (account.leave()) await account.load(id);
      }}
      onLink={local.link}
      onRemove={local.drop}
      onDiscard={local.discardBackup}
    />
  );
  return (
    <>
      {a && account && <AssistantLauncher s={a} locale={locale} planId={account.open?.a.id} onEvent={account.onAssistant} />}
      {account && <div className={`${PAGE} pb-6 empty:hidden`}>{accountImport}</div>}
      {empty ? (
        <div className={`${PAGE} pt-6 pb-(--page-end) lg:pt-10`}>
          <h1 className="text-title">{s.pageTitle}</h1>
          <p className="mt-2 max-w-reading text-muted-foreground max-lg:hidden">{s.lead}</p>
          <div className="mt-4 empty:hidden">
            <PlanMessages />
          </div>
          <Start s={s} locale={locale} tn={tn} prefix={prefix} full={full} setup={false} programmes={programmes} onCreate={addPlan} onCancel={active ? closeWindow : undefined} />
        </div>
      ) : courseData.state === "failed" ? (
        <NoCourseData plan={plan} />
      ) : (
        <OpenPlan key={account?.open?.a.id ?? active.id} />
      )}
    </>
  );
}

/** "MSc in …, started autumn 2026" */
function useAbout() {
  const { s, programmes, tin } = usePlannerState();
  return (plan: Plan, now: Date) => {
    const known = programmes.find((p) => p.code === plan.programme);
    const start = fill(termStarted(plan.start_term, now) ? s.startedIn : s.startsIn, { term: tin(plan.start_term) });
    const what = known ? fill(s.mscIn, { name: known.name }) : plan.programme ? programmeText(plan.programme) : null;
    return what ? `${what}, ${start}` : start.charAt(0).toUpperCase() + start.slice(1);
  };
}

/** The plan is here, but not one of its courses could be loaded: its name, and the ways on. */
function NoCourseData({ plan }: { plan: Plan }) {
  const { s, courseData, account } = usePlannerState();
  const about = useAbout();
  const [now] = useState(() => new Date());
  return (
    <div className={`${PAGE} flex flex-col gap-10 pt-6 pb-(--page-end) lg:pt-10`}>
      <div className="flex flex-col gap-1">
        <h1 className="text-title [overflow-wrap:anywhere]">{plan.title || s.untitled}</h1>
        <p className="text-body text-muted-foreground">{about(plan, now)}</p>
      </div>
      <PlanMessages />
      <div role="alert" className="flex flex-col items-start gap-2">
        <Signal kind="warning" />
        <h2 className="text-section">{s.noData}</h2>
        <p className="text-body text-muted-foreground">{account?.open ? s.noDataAccount : s.noDataText}</p>
        <div className="flex flex-wrap gap-2.5 pt-3">
          <Button onClick={courseData.again}>{s.tryAgain}</Button>
          <Button variant="secondary" onClick={() => downloadPlan(plan)}>
            {s.downloadPlan}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** The open plan: its head, what the server found in it, and its semesters or its timetable. */
function OpenPlan() {
  const state = usePlannerState();
  const { s, locale, info, check, sharedKey, programmes, account, sync, dirty, flags, connected, place, openWindow, setActive, apply, courseData } = state;
  const { plan, active } = useOpenPlan();
  const { terms, semesters, term, total, rules, now } = usePlanTerms();
  const wide = useMedia(WIDE);
  const about = useAbout();
  const [parts, setParts] = useState(false);
  const [sheet, setSheet] = useState<{ row: CheckRow; open: boolean } | null>(null);

  const open = account?.open ?? null;
  const mine = sync && sync.id === open?.a.id ? sync.state : null;
  const signedOut = !!open && mine === "signedOut";
  const canChange = !signedOut;
  const checks = useCheckRows(canChange);

  // The server's sums when they are about this plan, else our own from the course facts.
  const fresh = check.key === sharedKey ? check.result : null;
  const { ects, total: planned, goal } = summary(plan, active, info, fresh);
  const passed = [...summary({ ...plan, thesis: null, items: plan.items.filter((i) => i.status === "passed") }, active, info, null).ects.values()].reduce((x, y) => x + y, 0);
  const category = itemCategories(rules);
  const groups = semesterGroups(terms);
  const isEmpty = !plan.items.length && !plan.thesis;

  // One problem of the semester that shows stands over the page on a phone, and beside the timetable.
  const here = checks.rows.filter((r) => r.kind === "problem" && r.term && semesterOf(r.term) === semesterOf(term));
  const mark = (t: string): SemesterTab["mark"] => (checks.rows.some((r) => r.kind === "problem" && r.term && semesterOf(r.term) === semesterOf(t)) ? "problem" : semesterEcts(ects, t) > plan.ects_target + 5 ? "warning" : null);
  const tabs: SemesterTab[] = semesters.map((t) => ({ term: t, title: state.tn(t), short: termShort(t, locale), ects: Math.round(semesterEcts(ects, t) * 10) / 10, target: plan.ects_target, mark: mark(t) }));

  const add = (t: string) => openWindow({ kind: "add", term: t });
  const last = semesters.at(-1);
  const msc = programmes.some((p) => p.code === plan.programme) || /^msc\b/i.test(plan.programme ?? "");
  const thesisTerm = msc && !plan.thesis && last && semesters.length > 1 && !plan.items.some((i) => itemTerms(i, info).includes(last)) ? last : null;
  const menu: OwnPlan["menu"] = (item) => <ItemMenu item={item} notTaken={checks.notTaken(item.item_id)} />;
  const { held, ...drag } = useDrag((id) => {
    const item = plan.items.find((i) => i.item_id === id);
    if (item) return <CourseItem item={item} term={item.start_term} info={info} issues={[]} part={category[id]} look="moving" s={s} locale={locale} />;
    return plan.thesis && <PlanItem code={s.part_thesis} detail={fill(s.ects, { n: ectsText(plan.thesis.ects, locale) })} title={s.thesisTitle} part="thesis" look="moving" />;
  });
  function addSemester() {
    const until = nextSemesterEnd(terms.at(-1)!);
    setActive((p) => ({ ...p, until }));
    // Its title is the newest one: the terms are only known after the plan is drawn again.
    aimFocus(() => [...document.querySelectorAll<HTMLElement>('[id^="semester-"]')].at(-1));
    if (!wide) place.setTerm(isMain(until) ? until : `${until.endsWith("jan") ? Number(until.slice(0, 4)) - 1 : until.slice(0, 4)}-${until.endsWith("jan") ? "autumn" : "spring"}`);
  }
  const own: OwnPlan | undefined = canChange
    ? {
        menu,
        thesisMenu: plan.thesis && <ThesisMenu thesis={plan.thesis} />,
        onAdd: add,
        thesisTerm,
        onAddThesis: (t) => openWindow({ kind: "add", term: t, tab: "thesis" }),
        onKeep: (item) => apply(keepChange(s, item)),
        onAddSemester: semesters.length < MAX_SEMESTERS ? addSemester : undefined,
        ...(wide ? drag : {}),
      }
    : undefined;

  const lost = flags.frozen || (open ? signedOut || mine === "retry" : flags.saveFailed);
  const saving = !!open && dirty && connected;
  const status = <SaveStatus state={lost && connected ? "failed" : !connected ? (open && dirty ? "failed" : "offline") : saving ? "saving" : "saved"} s={s} />;
  const name = <PlansMenu trigger={<PlanName>{plan.title || s.untitled}</PlanName>} />;
  const off = !connected || signedOut;
  const why = off ? s.needsConnection : undefined;
  const semesterTabs = (look: "tab" | "chip", panel: string) => <SemesterTabs semesters={tabs} value={term} onChange={place.setTerm} look={look} label={s.semesters} panel={panel} s={s} locale={locale} />;
  const view = place.view;
  const loading = courseData.state === "loading";

  return (
    <>
      {!wide && view === "timetable" ? (
        <section className="border-b bg-card">
          <div className={`${PAGE} flex flex-col gap-1`}>
            <button type="button" onClick={() => place.setView("semesters", term)} className="-ml-1 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-md pr-2 text-button text-link">
              <ArrowLeft aria-hidden strokeWidth={1.75} className="size-4" />
              {s.backToPlan}
            </button>
            <h1 className="text-title">{s.timetable}</h1>
            {semesterTabs("tab", "plan-week")}
          </div>
        </section>
      ) : (
        <PlanHead
          name={name}
          status={status}
          about={<span>{about(plan, now)}</span>}
          aboutAction={
            canChange && (
              <button type="button" onClick={() => openWindow({ kind: "edit" })} className="hit-pad min-h-6 rounded-xs text-button text-link underline-offset-4 hover:underline">
                {s.editPlan}
              </button>
            )
          }
          actions={
            <>
              <Button variant="secondary" icon={<CalendarPlus aria-hidden strokeWidth={1.75} />} disabled={off} title={why} onClick={() => openWindow({ kind: "calendar", term: view === "timetable" ? term : undefined })}>
                {s.addToCalendar}
              </Button>
              <Button variant="secondary" icon={<Share aria-hidden strokeWidth={1.75} />} disabled={off} title={why} onClick={() => openWindow({ kind: "share" })}>
                {s.share}
              </Button>
            </>
          }
          rules={rules}
          ects={{ planned: Math.round(planned * 10) / 10, passed, total, goal }}
          programme={!!plan.programme}
          loading={loading}
          onSeeAll={rules ? () => setParts(true) : undefined}
          tabs={
            wide ? (
              <Tabs value={view} onValueChange={(v) => place.setView(v as PlanView, term)}>
                <TabsList variant="line" aria-label={s.views}>
                  <TabsTrigger value="semesters">{s.semesters}</TabsTrigger>
                  <TabsTrigger value="timetable">{s.timetable}</TabsTrigger>
                </TabsList>
              </Tabs>
            ) : (
              semesterTabs("tab", "plan-semesters")
            )
          }
          s={s}
          locale={locale}
        />
      )}
      <div className={`${PAGE} flex flex-col gap-4 pt-4 pb-(--page-end) lg:gap-6 lg:pt-6`}>
        <PlanMessages empty={isEmpty} />
        {isEmpty && canChange && <p className="text-body text-muted-foreground">{s.firstCourse}</p>}
        {loading ? (
          <div aria-busy="true" className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
            <p className="sr-only" role="status">
              {s.loadingPlan}
            </p>
            {semesters.map((t) => (
              <Skeleton key={t} of="semester" className={t === term ? "" : "max-lg:hidden"} />
            ))}
          </div>
        ) : view === "timetable" ? (
          <>
            {wide && semesterTabs("chip", "plan-week")}
            <div id="plan-week" role="tabpanel" tabIndex={-1} aria-label={fill(s.weekOf, { term: state.tin(term) })} className="flex flex-col gap-4 outline-none">
              {!wide && <SemesterLine title={state.tn(term)} ects={semesterEcts(ects, term)} target={plan.ects_target} />}
              <Timetable
                plan={plan}
                info={info}
                group={groups.find((g) => g.includes(term)) ?? groups[0]}
                ects={ects.get(term) ?? 0}
                issues={checks.issues}
                category={category}
                side={here.map((r) => <ClashPanel key={r.key} row={r} checks={checks} mine={canChange} />)}
                own={own && { onAdd: add, menu }}
                now={now}
                s={s}
                locale={locale}
              />
            </div>
          </>
        ) : (
          <>
            {wide ? !isEmpty && <PlanChecks checks={checks} wide mine={canChange} onOpen={() => {}} /> : here.map((r) => <ProblemCard key={r.key} row={r} checks={checks} mine={canChange} onOther={() => setSheet({ row: r, open: true })} />)}
            <div id="plan-semesters" {...(wide ? {} : { role: "tabpanel", "aria-label": state.tn(term) })}>
              <PlanSemesters plan={plan} info={info} issues={checks.issues} category={category} terms={terms} ects={ects} term={term} onTimetable={(t) => place.setView("timetable", t)} own={own} now={now} s={s} locale={locale} />
            </div>
            {!wide && !isEmpty && <PlanChecks checks={checks} wide={false} mine={canChange} above={here} onOpen={(row) => setSheet({ row, open: true })} />}
          </>
        )}
      </div>
      {held}
      {rules && (
        <PartsWindow
          open={parts}
          onClose={() => setParts(false)}
          rules={rules}
          onFind={
            canChange
              ? (part) => {
                  setParts(false);
                  const next = semesters.find((t) => semesterEcts(ects, t) < plan.ects_target && !(semesterOf(t) < semesterOf(term))) ?? term;
                  openWindow(part === "thesis" ? { kind: "add", term: thesisTerm ?? last ?? term, tab: "thesis" } : { kind: "add", term: next, only: part });
                }
              : undefined
          }
          s={s}
          locale={locale}
        />
      )}
      {!wide && <CheckSheet row={sheet?.row ?? null} open={!!sheet?.open} onClose={() => setSheet((x) => x && { ...x, open: false })} checks={checks} mine={canChange} />}
    </>
  );
}

/** The name and the ECTS of the semester over its timetable on a phone. */
function SemesterLine({ title, ects, target }: { title: string; ects: number; target: number }) {
  const { s, locale } = usePlannerState();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      <h2 className="text-section">{title}</h2>
      <p className="text-detail tabular-nums">
        <strong className="font-semibold">{ectsText(ects, locale)}</strong> {fill(s.ofEcts, { n: ectsText(target, locale) })}
      </p>
    </div>
  );
}
