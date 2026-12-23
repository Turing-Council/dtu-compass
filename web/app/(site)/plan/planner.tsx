"use client";

import { AssistantLauncher, type AssistantStrings } from "@/components/assistant-launcher";
import { useCallback, useRef, useState } from "react";
import { useAccountPlans } from "@/components/plan/use-account-plans";
import { useAddPlan } from "@/components/plan/use-add-plan";
import { useCourseInfo } from "@/components/plan/use-course-info";
import { useLocalPlans } from "@/components/plan/use-local-plans";
import { useOnline } from "@/components/plan/use-online";
import { usePlanCheck } from "@/components/plan/use-plan-check";
import { useSetupSteps } from "@/components/plan/use-setup-steps";
import { useUndoKeys } from "@/components/plan/use-undo-keys";
import {
  canUndo,
  commit,
  current,
  type LocalPlan,
  MAX_PLANS,
  nextOfferedTerm,
  type Plan,
  planChoices,
  undo,
} from "@/lib/plan";
import { Board } from "./board";
import { ProgressCard } from "./programme";
import type { Programme } from "@/lib/programme";
import { Setup } from "./setup";
import { type Check } from "@/lib/plan-checks";
import { addCourseChange } from "@/lib/plan-changes";
import { planNotes, plural, type S, termName } from "@/lib/plan-text";
import { BTN } from "./shared";
import { AccountImport } from "./account-import";
import { LINK_BTN, Toolbar } from "./toolbar";
import { ImportLink, Start } from "./new-plan";

export type { Check };

/** The planner (PLAN-01…12): plan store, undo/redo, checks, start options and export. `mode="import"`: /plan/import. */
export default function Planner({ s, a: as, locale, mode, programmes, onReady }: { s: S; a?: AssistantStrings; locale: "en" | "da"; mode: "plan" | "import"; programmes: Programme[]; onReady?: () => void }) {
  const [starting, setStarting] = useState(false);
  const [said, say] = useState(""); // the live region: what an action just did (moves, removals, fixes)
  const area = useRef<HTMLDivElement>(null);
  const prefix = locale === "da" ? "/da" : "";
  const tn = useCallback((t: string) => termName(t, locale), [locale]);
  const closeStart = useCallback(() => setStarting(false), []);

  const online = useOnline();
  const local = useLocalPlans(onReady);
  const { store, flags } = local;
  const account = useAccountPlans({ s, mode, online, say, onOpened: closeStart });
  const { acct, open, sync, dirty, load, loadAccount, leave } = account;
  const setup = useSetupSteps(acct, open);

  const inBrowser = store?.plans.find((p) => p.id === store.active) ?? null;
  const active = open?.local ?? inBrowser;
  const plan = active ? current(active) : null;
  const { info, addInfo } = useCourseInfo(plan, online);
  const { check, sharedKey } = usePlanCheck(plan, online);

  const isOpen = !!open;
  const setActive = useCallback(
    (fn: (p: LocalPlan) => LocalPlan) => {
      if (isOpen) account.update(fn);
      else local.update(fn);
    },
    [isOpen], // eslint-disable-line react-hooks/exhaustive-deps -- `update` only calls a state setter
  );
  const edit = useCallback((fn: (p: Plan) => Plan, label: string) => setActive((p) => commit(p, fn(current(p)), label, Date.now())), [setActive]);
  useUndoKeys(setActive);
  const { addPlan, claimTitle } = useAddPlan({ s, account, local, onAdded: closeStart });

  /** The switcher: a key from planChoices. */
  function pick(key: string) {
    if (!leave()) return;
    if (key.startsWith("acct:")) return void load(key.slice(5));
    account.close();
    local.activate(key);
  }

  if (!store || acct === undefined) return null; // the loader's placeholder stays until here
  const full = acct ? acct.plans.length >= acct.max : store.plans.length >= MAX_PLANS;

  const note = (text: string) => <p className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">{text}</p>;
  const notes = (
    <div role="status">
      {planNotes(flags, sync, open?.a.id).map(
        (n, i) =>
          n && (
            <p key={i} className="mt-4 rounded-md border border-dashed px-4 py-3 text-caption font-normal">
              {s[n.key]}
              {n.signIn && (
                <>
                  {" "}
                  <a href={`/api/auth/login?return_to=${encodeURIComponent(location.pathname)}`} className="text-link underline">
                    {s.signInAgain}
                  </a>
                </>
              )}
            </p>
          ),
      )}
    </div>
  );

  if (mode === "import") return <ImportLink s={s} locale={locale} tn={tn} prefix={prefix} full={full} onAdd={addPlan} notes={notes} />;

  // PLAN-01: a signed-in student chooses, per local plan, to import it into the account or discard it.
  const accountImport = !flags.frozen && (
    <AccountImport
      s={s}
      signedIn={!!acct}
      plans={store.plans}
      onImported={async (id) => {
        await loadAccount();
        if (leave()) await load(id);
      }}
      onLink={local.link}
      onRemove={local.drop}
      onDiscard={local.discardBackup}
    />
  );

  // Signed in, the assistant (AGT-06) with the open account plan as its page context.
  const assistant = as && acct && <AssistantLauncher s={as} locale={locale} planId={open?.a.id} onEvent={account.onAssistant} />;
  // Signed in, "Get set up" (PLAN-08).
  const { steps } = setup;
  const empty = !active || !plan || starting;
  // The card goes away (dismissed, or its last step done): focus moves to the plan, not to <body>.
  const toPlan = () => (area.current ?? document.getElementById("start-import"))?.focus();
  const setupCard = steps?.next && (
    <Setup
      s={s}
      prefix={prefix}
      steps={steps}
      next={steps.next}
      empty={empty}
      onReviewed={() => setup.reviewed(toPlan)}
      onDismiss={() => {
        setup.dismiss();
        toPlan();
      }}
    />
  );
  // `assistant` and `accountImport` keep their places in both views: the conversation and the import message survive a switch.
  // What an action just did; outside both views, so a message survives the switch (the last plan deleted).
  const live = (
    <p aria-live="polite" className="sr-only">
      {said}
    </p>
  );
  if (empty) {
    return (
      <>
        {live}
        {assistant}
        {setupCard}
        {accountImport}
        {notes}
        <Start s={s} locale={locale} tn={tn} prefix={prefix} full={full} setup={!!setupCard} programmes={programmes} onCreate={addPlan} onCancel={active ? () => setStarting(false) : undefined} />
      </>
    );
  }

  // PLAN-13: progress in the plan's MSc programme comes with the check (validate_plan `requirements`); a programme with
  // no rules for this intake says so. `req.programme` guards against the previous plan's answer while the next one loads.
  const covered = programmes.some((p) => p.code === plan.programme);
  const requirements = check.result?.requirements ?? null;
  const req = requirements?.programme === plan.programme ? requirements : null;
  const firstTerm = plan.start_term;
  /** "+ Plan" in the requirements: the term is chosen as Explore's "+ Plan" does, the next one the course runs in. */
  function addFromProgramme(code: string, periods: string[]) {
    const term = nextOfferedTerm(periods, new Date(), firstTerm); // the rules count only items from the intake on
    const change = addCourseChange(s, tn, code, term);
    edit(change.edit, change.label);
    say(change.said!);
  }

  return (
    <>
      {live}
      {assistant}
      {setupCard}
      {accountImport}
      <div className="mt-6 outline-none" ref={area} tabIndex={-1}>
        {notes}
        {open && (open.a.by || open.a.pending.length > 0) && (
          <div role="status" className="mb-4 flex flex-col gap-1 rounded-lg border border-border-strong bg-glass px-4 py-3 text-caption font-normal">
            {/* Undo only while the plan is still as the assistant left it: an edit since moves the version on. */}
            {open.undo && open.undo.at === open.a.version && !dirty ? (
              <p className="flex flex-wrap items-center gap-2">
                {s.assistantChanged}
                <button
                  type="button"
                  className={LINK_BTN}
                  onClick={() => {
                    if (!open.undo) return;
                    void account.undoAssistant(open.a.id, open.undo);
                    area.current?.focus(); // the bar goes away: focus stays in the plan
                  }}
                >
                  {s.undoAssistant}
                </button>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => {
                    account.dismissUndo();
                    area.current?.focus();
                  }}
                >
                  {s.dismiss}
                </button>
              </p>
            ) : (
              open.a.by && <p>{open.a.by === "assistant" ? s.byAssistant : s.byAgent}</p>
            )}
            {open.a.pending.length > 0 && (
              <p>
                {plural(s, "pending", open.a.pending.length)}{" "}
                <a href={`${prefix}/approvals${open.a.pending.length === 1 ? `/${open.a.pending[0]}` : ""}`} className="text-link underline">
                  {s.review}
                </a>
              </p>
            )}
          </div>
        )}
        <Toolbar
          s={s}
          active={active}
          plan={plan}
          prefix={prefix}
          claimTitle={claimTitle}
          onDeleteLocal={() => local.deletePlan(active.id)}
          setActive={setActive}
          edit={edit}
          onNew={() => setStarting(true)}
          full={full}
          choices={planChoices(store.plans, acct?.plans ?? [])}
          pick={pick}
          account={open && { saving: dirty, onDelete: account.remove }}
          info={info}
          check={check}
          locale={locale}
          programmes={programmes}
        />
        {covered && !req && check.result && check.state === "idle" && check.key === sharedKey && note(s.prog_uncovered)}
        {req && <ProgressCard key={`${active.id}:${plan.programme}`} s={s} locale={locale} req={req} items={plan.items} onAdd={addFromProgramme} />}
        <Board
          s={s}
          locale={locale}
          plan={plan}
          local={active}
          info={info}
          addInfo={addInfo}
          check={check}
          edit={edit}
          say={say}
          setView={(v) => setActive((p) => ({ ...p, ...v }))}
          tn={tn}
          undo={{ can: canUndo(active), run: () => setActive(undo) }}
        />
      </div>
    </>
  );
}
