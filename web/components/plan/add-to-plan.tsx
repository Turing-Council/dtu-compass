"use client";

import { Popover } from "@base-ui/react/popover";
import { CheckIcon } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { courseInfo } from "@/app/(site)/plan/actions";
import { Banner } from "@/components/banner";
import { useMedia, WIDE } from "@/components/motion/use-media";
import { isFailed } from "@/components/plan/api";
import { toast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Window, WindowFooter } from "@/components/ui/dialog";
import { FLOAT } from "@/components/ui/menu";
import { RadioRow } from "@/components/ui/radio-row";
import { SelectField } from "@/components/ui/select-field";
import { ects, fill, termLabel } from "@/lib/format";
import type { Dict } from "@/lib/i18n";
import { addCourse, commit, current, loadStore, MAX_ITEMS, type Plan } from "@/lib/plan";
import { type Choice, type Effect, effectOf, notOfferedIn, takeBack, termsToChoose } from "@/lib/add-to-plan";
import type { Info } from "@/lib/plan-view";
import { setWish } from "@/lib/plan-wish";
import { canKeep } from "@/lib/saved";
import { browserStorage, tabStorage } from "./storage";
import { activePlan, itemIn, type MyPlans, useMyPlans, writePlans } from "./use-my-plan";

export type AddStrings = Dict["coursePage"]["add"] & { close: string; or: string; periods: Record<string, string>; periodsIn: Record<string, string>; days: readonly string[]; blocked: string; blockedText: string };
export type AddCourse = { code: string; periods: string[] };
type Shared = { course: AddCourse; s: AddStrings; tag: string; prefix: string };

/**
 * "Add to plan" (CRS-03), from every page: floating at the button that opened it (`button`), below 1024 px a sheet. Which plan and which semester, and what that means
 * for the plan; when the course is in the plan already, where it is; without a plan, the way to make one. The plan is in
 * this browser and changed with the planner's own functions (lib/plan.ts), so it is one undo step there too.
 */
export default function AddToPlan({ open, onOpenChange, button, ...shared }: Shared & { open: boolean; onOpenChange: (open: boolean) => void; button: RefObject<HTMLButtonElement | null> }) {
  const mine = useMyPlans();
  const plan = activePlan(mine);
  const wide = useMedia(WIDE);
  // What it shows stays while it closes: "In your plan" must not flash in the closing box after a course was added.
  const [kind, setKind] = useState<"blocked" | "none" | "newer" | "in" | "add" | null>(null);
  const now = mine === undefined ? null : !plan || !mine ? (mine?.newer ? "newer" : "none") : itemIn(plan, shared.course.code) ? "in" : "add";
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) setWasOpen(open);
  if (open && (!wasOpen || kind === null)) {
    // A browser that keeps nothing has no plan and would not keep a new one: say so before anything is chosen.
    const next = (now === "none" || now === "add") && !canKeep(browserStorage) ? "blocked" : now;
    if (next !== kind) setKind(next);
  }
  const done = () => onOpenChange(false);
  const { course, s } = shared;
  // Another tab changed the plans, and what the box says is no longer so: it closes, and the next press starts anew.
  const past = open && ((kind === "in" && now !== "in") || (kind === "add" && !mine) || (kind === "none" && now !== "none"));
  useEffect(() => {
    if (past) onOpenChange(false);
  }, [past, onOpenChange]);

  const title = kind === "none" ? s.noneTitle : fill(kind === "in" ? s.inTitle : s.title, { code: course.code });
  const frame: Frame = (body, footer) =>
    wide ? (
      <Floating open={open} onOpenChange={onOpenChange} button={button} title={title} footer={footer}>
        {body}
      </Floating>
    ) : (
      <Window kind="sheet" open={open} onOpenChange={onOpenChange} title={title} closeLabel={s.close} finalFocus={button} footer={<WindowFooter>{footer}</WindowFooter>}>
        {body}
      </Window>
    );

  if (kind === "blocked")
    return frame(
      <Banner tone="problem" title={s.blocked}>
        {s.blockedText}
      </Banner>,
      <Button variant="secondary" onClick={done} className="w-full">
        {s.close}
      </Button>,
    );
  if (kind === "newer") return frame(<Banner tone="problem" title={s.newer} />, <OpenPlan s={s} prefix={shared.prefix} />);
  if (kind === "none") return <NoPlan {...shared} frame={frame} />;
  if (kind === "in" && mine && plan && itemIn(plan, course.code)) return <InPlan {...shared} mine={mine} plan={plan} frame={frame} done={done} />;
  if (kind === "add" && mine) return <Choose {...shared} mine={mine} open={open} frame={frame} done={done} />;
  return null;
}

type Frame = (body: ReactNode, footer: ReactNode) => ReactNode;

function Floating({ open, onOpenChange, button, title, footer, children }: { open: boolean; onOpenChange: (open: boolean) => void; button: RefObject<HTMLButtonElement | null>; title: string; footer: ReactNode; children: ReactNode }) {
  const head = useRef<HTMLHeadingElement>(null);
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Portal>
        <Popover.Positioner anchor={button} align="end" sideOffset={6} collisionPadding={8} collisionAvoidance={{ fallbackAxisSide: "none" }} className="z-50">
          <Popover.Popup initialFocus={head} finalFocus={button} className={`${FLOAT} flex max-h-(--available-height) w-95 max-w-[calc(100vw-1rem)] flex-col`}>
            <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto p-5">
              <Popover.Title ref={head} tabIndex={-1} className="font-heading text-card-title outline-none">
                {title}
              </Popover.Title>
              {children}
            </div>
            <div className="flex shrink-0 flex-col gap-2 border-t px-5 py-3.5">{footer}</div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function NoPlan({ course, s, prefix, frame }: Shared & { frame: Frame }) {
  return frame(
    <p className="text-detail text-muted-foreground">{s.noneText}</p>,
    <Button nativeButton={false} render={<a href={`${prefix}/plan`} onClick={() => setWish(tabStorage(), course.code, course.periods, Date.now())} />} className="w-full">
      {s.create}
    </Button>,
  );
}

const OpenPlan = ({ s, prefix }: { s: AddStrings; prefix: string }) => (
  <Button variant="secondary" nativeButton={false} render={<a href={`${prefix}/plan`} />} className="w-full">
    {s.open}
  </Button>
);

const nameOf = (plan: Plan, s: AddStrings) => plan.title || s.untitled;

function InPlan({ course, s, prefix, mine, plan, frame, done }: Shared & { mine: MyPlans; plan: Plan; frame: Frame; done: () => void }) {
  const item = itemIn(plan, course.code)!;

  async function remove() {
    const { store, newer } = loadStore(browserStorage()); // the planner may have changed it in another tab
    const local = store.plans.find((p) => p.id === (mine.store.active ?? mine.store.plans[0]?.id));
    if (newer || !local) return toast({ kind: "problem", text: s.newer });
    const at = Date.now();
    const next = commit(local, { ...current(local), items: current(local).items.filter((i) => i.item_id !== item.item_id) }, fill(s.history, { code: course.code }), at);
    if (!(await writePlans({ ...store, plans: store.plans.map((p) => (p.id === local.id ? next : p)) }))) return toast({ kind: "problem", text: s.failedRemove });
    done();
    toast({ kind: "done", text: fill(s.removed, { code: course.code, plan: nameOf(plan, s) }), action: { label: s.undo, onClick: () => undoAt(local.id, at, s) } });
  }

  return frame(
    <p className="flex items-start gap-2.5">
      <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-good-surface text-good-text">
        <CheckIcon strokeWidth={1.75} className="size-4" />
      </span>
      <span className="flex min-w-0 flex-col">
        <strong className="text-body font-semibold">{termLabel(item.start_term, s.periods)}</strong>
        <span className="text-detail text-muted-foreground [overflow-wrap:anywhere]">{nameOf(plan, s)}</span>
      </span>
    </p>,
    <>
      <OpenPlan s={s} prefix={prefix} />
      <Button variant="ghost" onClick={() => void remove()} className="w-full">
        {s.remove}
      </Button>
    </>,
  );
}

/** Adds the course as one undo step, or says in words why it could not. */
async function addTo(planId: string, code: string, term: string, s: AddStrings): Promise<{ planId: string; at: number; before: string | null } | string> {
  const { store, newer } = loadStore(browserStorage()); // the planner may have changed it in another tab
  if (newer) return s.newer;
  const at = Date.now();
  const res = addCourse(store, planId, code, term, `+ ${code} · ${termLabel(term, s.periods)}`, { id: crypto.randomUUID(), title: s.untitled, label: s.create }, at);
  return res && (await writePlans(res.store)) ? { planId: res.planId, at, before: store.active } : s.failed;
}

async function undoAt(planId: string, at: number, s: AddStrings, before?: string | null) {
  const back = takeBack(loadStore(browserStorage()).store, planId, at, before);
  if (!back || !(await writePlans(back))) toast({ kind: "problem", text: s.failedRemove });
}

/** What the plan's courses and this one are (ECTS, times): asked once while the box is open. Null until then, `false` when it failed. */
function useFacts(codes: string[], open: boolean): Info | null | false {
  const key = [...new Set(codes)].sort().join(",");
  const [facts, setFacts] = useState<{ key: string; info: Info | false } | null>(null);
  useEffect(() => {
    if (!open || facts?.key === key) return;
    let gone = false;
    const show = (info: Info | false) => !gone && setFacts({ key, info });
    courseInfo(key.split(",")).then(
      (res) => show(isFailed(res) ? false : Object.fromEntries(res.map((c) => [c.code, c]))),
      () => show(false),
    );
    return () => void (gone = true);
  }, [key, open, facts?.key]);
  return facts?.key === key ? facts.info : null;
}

function effectText(e: Effect | null, s: AddStrings, tag: string): string | null {
  if (!e) return null;
  if (e.kind === "adds") return s.adds;
  if (e.kind === "clash") return e.at ? fill(s.sameTime, { code: e.code, time: e.at }) : fill(s.samePeriod, { code: e.code });
  return fill(e.kind === "over" ? s.over : s.fits, { n: ects(e.ects, tag) ?? "", goal: e.goal });
}

function Choose({ course, s, tag, mine, open, frame, done }: Shared & { mine: MyPlans; open: boolean; frame: Frame; done: () => void }) {
  const { store, newer } = mine;
  const [planId, setPlanId] = useState(store.active ?? store.plans[0].id);
  const [term, setTerm] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const local = store.plans.find((p) => p.id === planId) ?? store.plans[0];
  const plan = current(local);
  const facts = useFacts([course.code, ...plan.items.map((i) => i.code)], open);
  const terms = termsToChoose(course.periods, new Date(), plan.start_term);
  const choices: Choice[] = terms.map((t) => ({ term: t, effect: facts ? effectOf(local, course.code, t, facts, s.days) : null }));
  const chosen = choices.find((c) => c.term === term) ?? choices[0];
  const clash = chosen?.effect?.kind === "clash" ? chosen.effect : null;
  const overlap = facts && facts[course.code]?.point_lock_codes?.find((code) => itemIn(plan, code));
  const already = itemIn(plan, course.code); // in a plan that is not the open one
  const full = plan.items.length >= MAX_ITEMS;
  const notIn = notOfferedIn(course.periods).map((p) => s.periodsIn[p]);
  const inside = chosen && `${s.periodsIn[chosen.term.slice(5)]} ${chosen.term.slice(0, 4)}`;

  async function add() {
    if (busy || !chosen) return;
    setBusy(true);
    const res = await addTo(local.id, course.code, chosen.term, s);
    setBusy(false);
    if (typeof res === "string") return setProblem(res);
    done();
    toast({ kind: "done", text: fill(s.added, { code: course.code, term: inside! }), action: { label: s.undo, onClick: () => undoAt(res.planId, res.at, s, res.before) } });
  }

  return frame(
    <>
      <SelectField
        label={s.plan}
        placeholder={s.choosePlan}
        closeLabel={s.close}
        options={store.plans.map((p) => ({ value: p.id, label: nameOf(current(p), s) }))}
        value={local.id}
        onValueChange={(v) => {
          setPlanId(v);
          setProblem(null);
        }}
      />
      {already ? (
        <Banner title={fill(s.inTitle, { code: course.code })}>{termLabel(already.start_term, s.periods)}</Banner>
      ) : (
        <>
          <fieldset aria-describedby={`${id}-note`} className="flex flex-col gap-2" aria-busy={facts === null}>
            <legend className="mb-1.5 text-detail font-semibold">{s.semester}</legend>
            {choices.map((c) => (
              <RadioRow
                key={c.term}
                name={`${id}-term`}
                value={c.term}
                checked={c.term === chosen.term}
                onChange={() => setTerm(c.term)}
                label={termLabel(c.term, s.periods)}
                detail={facts === null ? s.checking : effectText(c.effect, s, tag)}
              />
            ))}
          </fieldset>
          <p id={`${id}-note`} className="-mt-1.5 text-detail text-muted-foreground empty:hidden">
            {course.periods.length === 0 ? s.notOffered : notIn.length > 0 && fill(s.notIn, { periods: notIn.join(` ${s.or} `) })}
          </p>
          {clash && (
            <Banner tone="problem" title={effectText(clash, s, tag)}>
              {s.clashText}
            </Banner>
          )}
          {overlap && (
            <Banner tone="warning" title={fill(s.overlapTitle, { code: overlap })}>
              {s.overlapText}
            </Banner>
          )}
        </>
      )}
      {(problem || newer || full) && (
        <Banner tone="problem" role="alert" title={problem ?? (newer ? s.newer : fill(s.full, { n: plan.items.length }))} />
      )}
    </>,
    <Button loading={busy} disabled={!!already || newer || full} onClick={() => void add()} className="w-full">
      {fill(clash || overlap ? s.submitAnyway : s.submit, { term: inside })}
    </Button>,
  );
}
