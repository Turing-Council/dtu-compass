"use client";

import { CalendarPlus, Copy, Ellipsis, Share } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { CourseInfo, Issue } from "@/app/(site)/plan/actions";
import { PartRow } from "@/components/plan/part-row";
import { PlanHead, PlanName } from "@/components/plan/plan-head";
import { PlanItem } from "@/components/plan/plan-item";
import { PlanSemesters } from "@/components/plan/plan-semesters";
import { SaveStatus } from "@/components/plan/save-status";
import { AddRow, SemesterCard, ShortPeriod } from "@/components/plan/semester-card";
import { type SemesterTab, SemesterTabs } from "@/components/plan/semester-tabs";
import { Button } from "@/components/ui/button";
import type { Item, Plan } from "@/lib/plan";
import type { NoteKind } from "@/lib/plan-notes";
import { fill, type S, termName, termShort } from "@/lib/plan-text";
import type { CategoryProgress, Requirements } from "@/lib/programme";

// Made-up courses (codes 00001…): a plan with one of everything, in the shape the planner has.
const course = (code: string, title: string, ects: number, slots: string[], rest: Partial<CourseInfo> = {}): CourseInfo => ({ code, title, ects, slots, periods: ["autumn", "spring"], weeks: 13, span: 1, ...rest });
export const INFO = Object.fromEntries(
  [
    course("00001", "Example course one", 5, ["E1A"]),
    course("00002", "Example course two with a name that is long enough to need more than two lines in a narrow card, so that it is cut", 7.5, ["E3A", "F2A"]),
    course("00003", "Example course three", 5, ["F7"]),
    course("00004", "Example course four", 10, ["E5A", "E5B"]),
    course("00005", "Example course five", 5, ["E5A"]),
    course("00006", "Example course six", 5, [], { weeks: 3, periods: ["jan"] }),
    course("00007", "Example course seven", 10, ["E3B", "F3B"], { span: 2, weeks: 26 }),
    course("00008", "Example course eight", 5, []),
  ].map((c) => [c.code, c]),
);
const item = (n: number, code: string, start_term: string, rest: Partial<Item> = {}): Item => ({ item_id: `i${n}`, code, start_term, status: "planned", ...rest });
export const PLAN: Plan = {
  title: "Example plan",
  programme: "msc-example",
  start_term: "2026-autumn",
  ects_target: 30,
  thesis: { start_term: "2028-spring", ects: 30 },
  items: [
    item(1, "00001", "2026-autumn", { status: "passed", grade: 7 }),
    item(2, "00002", "2026-autumn", { status: "failed" }),
    item(3, "00006", "2027-jan"),
    item(4, "00003", "2027-spring", { status: "enrolled" }),
    item(5, "00008", "2027-spring", { suggested: true }),
    item(6, "00004", "2027-autumn"),
    item(7, "00005", "2027-autumn"),
    item(8, "00007", "2027-autumn"),
  ],
};
const CLASH: Issue = { code: "schedule_clash", severity: "error", item_id: "i6", related: ["i7"], codes: ["00004", "00005"], term: "2027-autumn", missing_any_of: [], slot: "E5A", exam_slot: null, offered_periods: [], ects: null, target: null, fix_ops: [] };
const part = (kind: CategoryProgress["kind"], required_ects: number, planned_ects: number, passed_ects: number): CategoryProgress => ({ kind, required_ects, planned_ects, passed_ects, groups: [] });
const RULES: Requirements = {
  programme: "msc-example",
  programme_name: "MSc Example",
  intake: "2026-autumn",
  total_ects: 120,
  source_url: "https://www.dtu.dk/",
  spec_url: "https://student.dtu.dk/",
  categories: [part("programme", 50, 32.5, 15), part("foundation", 10, 10, 10), part("elective", 30, 10, 0), part("thesis", 30, 0, 0)],
  item_category: [],
  not_counted: [],
  notes_untrusted: [],
};
const CATEGORY = { i1: "programme", i2: "programme", i3: "foundation", i4: "foundation", i5: "elective", i6: "programme", i7: "programme", i8: "elective" } as const;

function Piece({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t pt-4">
      <h3 className="text-small font-semibold text-muted-foreground">{name}</h3>
      {children}
    </div>
  );
}

/** The parts of the planner that stand on more than one page, each in its states. */
export function PlanPartsDemo({ id, s, locale }: { id: string; s: S; locale: "en" | "da" }) {
  const [term, setTerm] = useState("2027-autumn");
  const semesters: SemesterTab[] = ["2026-autumn", "2027-spring", "2027-autumn", "2028-spring"].map((t, i) => ({
    term: t,
    title: termName(t, locale),
    short: termShort(t, locale),
    ects: [20, 17.5, 25, 0][i],
    target: 30,
    mark: ([null, "warning", "problem", null] as const)[i],
  }));
  const tabs = <SemesterTabs semesters={semesters} value={term} onChange={setTerm} label={s.semesters} s={s} locale={locale} />;
  const dots = (
    <Button variant="ghost" size="icon-xs" aria-label={fill(s.courseMenu, { code: "00001" })}>
      <Ellipsis aria-hidden strokeWidth={1.75} className="size-5" />
    </Button>
  );
  const sums = { planned: 52.5, passed: 25, total: 120 };
  const notes: Record<NoteKind, string> = { problem: fill(s.note_taken, { time: "Wed 8–12" }), warning: s.note_twice, tip: fill(s.note_needs, { code: "00001" }), passed: `${s.passed}, 7`, failed: `${s.failed}, 00`, now: s.takingNow, on: fill(s.note_goesOn, { term: "2028" }), noTime: s.note_noTime };
  return (
    <div className="flex flex-col gap-8">
      <Piece name="Plan head: the student's own plan">
        <PlanHead
          name={<PlanName>Example plan</PlanName>}
          status={<SaveStatus state="saved" s={s} />}
          about={<span>MSc Example, {fill(s.startedIn, { term: "2026" })}</span>}
          actions={
            <>
              <Button variant="secondary" icon={<CalendarPlus aria-hidden strokeWidth={1.75} />}>Calendar</Button>
              <Button variant="secondary" icon={<Share aria-hidden strokeWidth={1.75} />}>Share</Button>
            </>
          }
          rules={RULES}
          ects={sums}
          onSeeAll={() => {}}
          tabs={tabs}
          s={s}
          locale={locale}
        />
      </Piece>
      <Piece name="Plan head: a shared plan that does not say what is passed">
        <PlanHead shared results={false} name="Example plan" about="MSc Example" actions={<Button icon={<Copy aria-hidden strokeWidth={1.75} />}>Copy</Button>} rules={RULES} ects={sums} s={s} locale={locale} />
      </Piece>
      <Piece name="Plan head: a programme without rules, and no programme">
        <PlanHead name={<PlanName>Example plan</PlanName>} status={<SaveStatus state="saving" s={s} />} rules={null} programme ects={{ planned: 85, passed: 60, total: 180 }} s={s} locale={locale} />
        <PlanHead name={<PlanName>Example plan</PlanName>} status={<SaveStatus state="failed" s={s} />} rules={null} programme={false} ects={{ planned: 20, passed: 5, total: null, goal: 60 }} s={s} locale={locale} />
      </Piece>
      <Piece name="Semester tabs as buttons">
        <SemesterTabs look="chip" semesters={semesters} value={term} onChange={setTerm} label={s.semesters} s={s} locale={locale} />
      </Piece>
      <Piece name="Semesters of a plan that can be changed">
        <PlanSemesters
          plan={PLAN}
          info={INFO}
          issues={[CLASH]}
          category={CATEGORY}
          term={term}
          now={new Date(2026, 11, 24)}
          onTimetable={() => {}}
          own={{ menu: () => dots, thesisMenu: dots, onAdd: () => {}, onKeep: () => {}, onAddSemester: () => {} }}
          s={s}
          locale={locale}
        />
      </Piece>
      <Piece name="Notes, and an item that is moved">
        <ul className="grid gap-2 lg:grid-cols-4">
          {(Object.keys(notes) as NoteKind[]).map((kind) => (
            <PlanItem key={kind} code="00001" detail="5 ECTS" title="Example course" part="programme" notes={[{ kind, text: notes[kind] }]} menu={dots} />
          ))}
          <PlanItem look="moving" code="00001" detail="5 ECTS" title="Moving" part="thesis" menu={dots} />
          <PlanItem look="left" code="00001" detail="5 ECTS" title="Its old place" menu={dots} />
        </ul>
      </Piece>
      <Piece name="A semester while a course is dragged">
        <div className="grid gap-4 lg:grid-cols-3">
          <SemesterCard look="drop" title="Drop" titleId={`${id}-drop`} ects={0} target={30} week={null} add={<AddRow>{s.dropHere}</AddRow>} s={s} locale={locale} />
          <SemesterCard look="off" title="Off" titleId={`${id}-off`} ects={37.5} target={30} week={null} notice={fill(s.note_notOffered, { season: s.in_autumn })} add={<AddRow>{s.addCourse}</AddRow>} s={s} locale={locale}>
            <PlanItem code="00001" detail="5 ECTS" title="Example course" part="programme" menu={dots} />
          </SemesterCard>
          <ShortPeriod title={fill(s.threeWeeks, { month: "2027" })} onAdd={() => {}} s={s} />
        </div>
      </Piece>
      <Piece name="Parts of the degree">
        <div className="grid gap-x-6 lg:grid-cols-2">
          {RULES.categories.map((c) => (
            <PartRow key={c.kind} part={c} s={s} locale={locale} />
          ))}
        </div>
      </Piece>
    </div>
  );
}
