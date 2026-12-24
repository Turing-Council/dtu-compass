"use client";

import { ArrowRight, BookOpen, CircleCheck, Ellipsis, GraduationCap, Trash2, Undo2 } from "lucide-react";
import { type ComponentProps, type ReactElement, useEffect, useRef, useState } from "react";
import { Menu, MenuDivider, MenuItem } from "@/components/ui/menu";
import type { CourseInfo } from "@/app/(site)/plan/actions";
import { gradeChange, moveChange, moveThesisChange, removeChange, removeThesisChange, statusChange } from "@/lib/plan-changes";
import { movable } from "@/lib/plan-rows";
import { capital, ectsText, fill, gradeText } from "@/lib/plan-text";
import { moveRows, termStarted } from "@/lib/plan-view";
import { GRADES, isMain, type Item, period, STATUSES, type Thesis } from "@/lib/plan";
import { intakeOf } from "@/lib/programme";
import { aimFocus, menuOf } from "./focus";
import { semesterId } from "./plan-semesters";
import { useOpenPlan, usePlannerState } from "./planner-context";
import { usePlanTerms } from "./use-plan-terms";

const icon = { "aria-hidden": true, strokeWidth: 1.75 } as const;

/** The dots at the end of a course. `item` finds it again after a move. */
function Dots({ item, label, ...props }: { item: string; label: string } & ComponentProps<"button">) {
  return (
    <button type="button" data-item-menu={item} aria-label={label} {...props} className="hit-pad -my-1 -mr-1 inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-muted aria-expanded:bg-muted">
      <Ellipsis {...icon} className="size-5" />
    </button>
  );
}

/** What a course or the thesis can do from its menu and from the plan checks, with the focus where it belongs afterwards. */
export function useItemActions() {
  const { s, tn, tin, active, apply, say, place } = usePlannerState();
  const onPhone = (term: string) => place.setTerm(intakeOf(term)); // only one semester shows there: go with the course
  return {
    move(item: Item, to: string) {
      apply(moveChange(s, tn, item, to, { inside: tin, versions: active?.versions.slice(0, active.cursor + 1) }));
      onPhone(to);
      aimFocus(() => menuOf(item.item_id));
    },
    moveThesis(to: string) {
      apply(moveThesisChange(s, tn, to, tin));
      onPhone(to);
      aimFocus(() => menuOf("thesis"));
    },
    remove(item: Item) {
      apply(removeChange(s, item, tin));
      aimFocus(() => document.getElementById(semesterId(intakeOf(item.start_term))));
    },
    removeThesis(thesis: Thesis) {
      apply(removeThesisChange(s, thesis.start_term, tin));
      aimFocus(() => document.getElementById(semesterId(thesis.start_term)));
    },
    /** One change of status or grade; the card shows it, so it is only said. */
    set(change: ReturnType<typeof statusChange>, said = change.label) {
      apply(change);
      say(said);
    },
  };
}

/** Where it can go: every semester with why not, and the next one in which it runs. */
function MoveTo({ start, course, onMove }: { start: string; course?: CourseInfo; onMove: (term: string) => void }) {
  const { s, tn } = usePlannerState();
  const { terms, now } = usePlanTerms();
  const detail = { here: () => s.m_here, no: (t: string) => fill(s.note_notOffered, { season: s[`in_${period(t)}`] }), over: () => s.teachingOver, adds: () => s.m_adds, free: () => undefined };
  return moveRows(start, course, terms, now).map(({ term, state }) => (
    <MenuItem key={term} label={tn(term)} detail={detail[state](term)} selected={state === "here"} disabled={state === "no"} onSelect={() => state !== "here" && onMove(term)} />
  ));
}

type View = "main" | "move" | "status" | "grade";

/** Everything a course of the plan can do (PLAN-02, PLAN-06). Each step takes the place of the one before it, in the same menu. */
export function ItemMenu({ item, notTaken }: { item: Item; notTaken?: () => void }) {
  const { s, tn, info, prefix } = usePlannerState();
  const act = useItemActions();
  const [view, setView] = useState<View>("main");
  const box = useRef<HTMLDivElement>(null);
  const { now } = usePlanTerms();
  const { code } = item;
  const course = info[code];
  const started = termStarted(item.start_term, now);

  // The row that was pressed is gone: the focus goes to the chosen row of the new ones, else to the first.
  useEffect(() => {
    if (view === "main") return;
    const frame = requestAnimationFrame(() => (box.current?.querySelector<HTMLElement>("[aria-checked=true]") ?? box.current?.querySelector<HTMLElement>("[role^=menuitem]"))?.focus());
    return () => cancelAnimationFrame(frame);
  }, [view]);

  const name = course?.title ? `${code} ${course.title}` : code;
  const title = { main: name, move: fill(s.m_moveTo, { code }), status: fill(s.m_statusOf, { code }), grade: fill(s.m_gradeIn, { code }) }[view];
  return (
    <Menu
      trigger={<Dots item={item.item_id} label={fill(s.courseMenu, { code })} />}
      title={title}
      text={view === "grade" ? s.m_gradePrivate : undefined}
      asks={view !== "main"}
      closeLabel={s.close}
      align="end"
      onOpenChange={(open) => open && setView("main")}
    >
      <div ref={box} key={view}>
        {view === "main" && (
          <>
            {course && <MenuItem icon={<BookOpen {...icon} />} label={s.m_open} href={`${prefix}/course/${code}`} />}
            <MenuItem icon={<ArrowRight {...icon} />} label={s.m_move} stay onSelect={() => setView("move")} />
            <MenuItem icon={<CircleCheck {...icon} />} label={s.m_status} endText={item.status === "enrolled" ? s.takingNow : s[item.status]} stay onSelect={() => setView("status")} />
            {started && (
              <MenuItem icon={<GraduationCap {...icon} />} label={item.grade == null ? s.m_addGrade : s.m_grade} endText={item.grade == null ? undefined : gradeText(item.grade)} stay onSelect={() => setView("grade")} />
            )}
            {notTaken && <MenuItem icon={<Undo2 {...icon} />} label={s.m_notTaken} onSelect={notTaken} />}
            <MenuDivider />
            <MenuItem icon={<Trash2 {...icon} />} label={s.m_remove} danger onSelect={() => act.remove(item)} />
          </>
        )}
        {view === "move" && <MoveTo start={item.start_term} course={course} onMove={(to) => act.move(item, to)} />}
        {view === "status" &&
          STATUSES.map((status) => {
            const early = !started && status !== "planned" && status !== item.status;
            return (
              <MenuItem
                key={status}
                label={status === "enrolled" ? s.takingNow : s[status]}
                detail={early ? fill(s.m_notStarted, { term: tn(item.start_term) }) : status === "failed" ? s.m_failedDetail : undefined}
                selected={item.status === status}
                disabled={early}
                stay={status === "passed"}
                onSelect={() => {
                  if (status !== item.status) act.set(statusChange(s, item, status));
                  if (status === "passed") setView("grade");
                }}
              />
            );
          })}
        {view === "grade" &&
          [...GRADES, null].map((grade) => (
            <MenuItem key={String(grade)} label={grade === null ? s.noGrade : gradeText(grade)} selected={(item.grade ?? null) === grade} onSelect={() => grade !== (item.grade ?? null) && act.set(gradeChange(s, item, grade), `${item.code}: ${grade === null ? s.noGrade : gradeText(grade)}`)} />
          ))}
      </div>
    </Menu>
  );
}

/** The thesis moves and goes as one thing (PLAN-13). */
export function ThesisMenu({ thesis }: { thesis: Thesis }) {
  const { s } = usePlannerState();
  const act = useItemActions();
  const [moving, setMoving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!moving) return;
    const frame = requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("[aria-checked=true]")?.focus());
    return () => cancelAnimationFrame(frame);
  }, [moving]);
  return (
    <Menu trigger={<Dots item="thesis" label={s.thesisMenu} />} title={moving ? s.m_moveThesis : s.thesisTitle} asks={moving} closeLabel={s.close} align="end" onOpenChange={(open) => open && setMoving(false)}>
      <div ref={box} key={String(moving)}>
        {moving ? (
          <MoveTo start={thesis.start_term} onMove={act.moveThesis} />
        ) : (
          <>
            <MenuItem icon={<ArrowRight {...icon} />} label={s.m_move} stay onSelect={() => setMoving(true)} />
            <MenuDivider />
            <MenuItem icon={<Trash2 {...icon} />} label={s.m_remove} danger onSelect={() => act.removeThesis(thesis)} />
          </>
        )}
      </div>
    </Menu>
  );
}

/** "Move thesis" in the plan checks. */
export function MoveThesis({ trigger }: { trigger: ReactElement }) {
  const { s } = usePlannerState();
  const { plan } = useOpenPlan();
  const act = useItemActions();
  if (!plan.thesis) return null;
  return (
    <Menu trigger={trigger} title={s.m_moveThesis} asks closeLabel={s.close} align="end">
      <MoveTo start={plan.thesis.start_term} onMove={act.moveThesis} />
    </Menu>
  );
}

/** "Move a course" in the plan checks: first which one of the semester, then where to. */
export function MoveCourse({ trigger, term }: { trigger: ReactElement; term: string }) {
  const { s, info, locale } = usePlannerState();
  const { plan } = useOpenPlan();
  const act = useItemActions();
  const [item, setItem] = useState<Item | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!item) return;
    const frame = requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("[aria-checked=true]")?.focus());
    return () => cancelAnimationFrame(frame);
  }, [item]);
  const about = (i: Item) => [info[i.code]?.title, info[i.code]?.ects != null && `${ectsText(info[i.code].ects!, locale)} ECTS`, !isMain(i.start_term) && capital(s[`in_${period(i.start_term)}`])].filter(Boolean).join(", ");
  return (
    <Menu trigger={trigger} title={item ? fill(s.m_moveTo, { code: item.code }) : s.m_whichMove} asks closeLabel={s.close} align="end" onOpenChange={(open) => open && setItem(null)}>
      <div ref={box} key={item?.item_id ?? ""}>
        {item ? <MoveTo start={item.start_term} course={info[item.code]} onMove={(to) => act.move(item, to)} /> : movable(plan, term).map((i) => <MenuItem key={i.item_id} label={i.code} detail={about(i)} stay onSelect={() => setItem(i)} />)}
      </div>
    </Menu>
  );
}
