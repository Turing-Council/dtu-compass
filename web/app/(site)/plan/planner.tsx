"use client";

import { AssistantLauncher, type AssistantStrings } from "@/components/assistant-launcher";
import { useRef } from "react";
import { PlannerProvider, usePlannerState } from "@/components/plan/planner-context";
import { usePlanner } from "@/components/plan/use-planner";
import { useSetupSteps } from "@/components/plan/use-setup-steps";
import { PlanWindows } from "@/components/plan/windows";
import { nextOfferedTerm } from "@/lib/plan";
import { Board } from "./board";
import { ProgressCard } from "./programme";
import type { Programme } from "@/lib/programme";
import { Setup } from "./setup";
import { type Check } from "@/lib/plan-checks";
import { addCourseChange } from "@/lib/plan-changes";
import { planNotes, plural, type S } from "@/lib/plan-text";
import { BTN } from "./shared";
import { AccountImport } from "./account-import";
import { LINK_BTN, Toolbar } from "./toolbar";
import { ImportLink, Start } from "./new-plan";

export type { Check };

/** The planner (PLAN-01…12): provides its state (components/plan/use-planner.ts) to the page and its windows. `mode="import"`: /plan/import. */
export default function Planner({ s, w, a, locale, mode, programmes, onReady }: { s: S; w: S; a?: AssistantStrings; locale: "en" | "da"; mode: "plan" | "import"; programmes: Programme[]; onReady?: () => void }) {
  const state = usePlanner({ s, w, locale, mode, programmes, onReady });
  if (!state) return null; // the loader's placeholder stays until here
  return (
    <PlannerProvider value={state}>
      <TodaysView a={a} mode={mode} />
      <PlanWindows />
    </PlannerProvider>
  );
}

/** Today's page, until the new one takes its place. "New plan" is the "create" window: it shows the start cards. */
function TodaysView({ a: as, mode }: { a?: AssistantStrings; mode: "plan" | "import" }) {
  const state = usePlannerState();
  const { s, locale, prefix, tn, programmes, active, plan, info, addInfo, check, sharedKey, edit, say, said, setActive, account, store, flags, sync, dirty, full, addPlan } = state;
  const { openWindow, closeWindow } = state;
  const open = account?.open ?? null;
  const area = useRef<HTMLDivElement>(null);
  const setup = useSetupSteps(account, open);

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
      signedIn={!!account}
      plans={store.plans}
      onImported={async (id) => {
        if (!account) return;
        await account.loadAccount();
        if (account.leave()) await account.load(id);
      }}
      onLink={state.local.link}
      onRemove={state.local.drop}
      onDiscard={state.local.discardBackup}
    />
  );

  // Signed in, the assistant (AGT-06) with the open account plan as its page context.
  const assistant = as && account && <AssistantLauncher s={as} locale={locale} planId={open?.a.id} onEvent={account.onAssistant} />;
  // Signed in, "Get set up" (PLAN-08).
  const { steps } = setup;
  const empty = !active || !plan || state.window?.kind === "create";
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
        <Start s={s} locale={locale} tn={tn} prefix={prefix} full={full} setup={!!setupCard} programmes={programmes} onCreate={addPlan} onCancel={active ? closeWindow : undefined} />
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
                    void account?.undoAssistant(open.a.id, open.undo);
                    area.current?.focus(); // the bar goes away: focus stays in the plan
                  }}
                >
                  {s.undoAssistant}
                </button>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => {
                    account?.dismissUndo();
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
          claimTitle={state.claimTitle}
          onDeleteLocal={state.deletePlan}
          setActive={setActive}
          edit={edit}
          onNew={() => openWindow({ kind: "create" })}
          full={full}
          choices={state.choices}
          pick={state.pick}
          account={open && { saving: dirty, onDelete: state.deletePlan }}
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
          undo={{ can: state.canUndo, run: state.undo }}
        />
      </div>
    </>
  );
}
