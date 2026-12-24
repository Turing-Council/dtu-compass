import { EllipsisIcon } from "lucide-react";
import type { ReactNode } from "react";
import { AnswerRow } from "@/components/answer-row";
import { ComparedTag } from "@/components/compared-tag";
import { CourseCard } from "@/components/course-card";
import { CourseCode } from "@/components/course-code";
import { CourseLinkRow } from "@/components/course-link-row";
import { CourseRow } from "@/components/course-row";
import { DefinitionRow } from "@/components/definition-row";
import { GradeBars, GradeChart } from "@/components/grade-distribution";
import { InfoPopover } from "@/components/info-popover";
import { Key } from "@/components/key";
import { ListEnd } from "@/components/list-end";
import { MetricTile } from "@/components/metric-tile";
import { NeedleMark } from "@/components/needle-mark";
import { PageHead } from "@/components/page-head";
import { Rating } from "@/components/rating";
import { SaveButton } from "@/components/save-button";
import { SectionHead } from "@/components/section-head";
import { SplitBar } from "@/components/split-bar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { WeekGrid, WeekSlot, WeekSlotButton } from "@/components/week-grid";
import { WeekMini } from "@/components/week-mini";
import { WhenTag } from "@/components/when-tag";
import { WorkloadTag } from "@/components/workload-tag";
import type { CourseHit } from "@/lib/api/client";
import type { GradeCounts } from "@/lib/grades";
import type { PartLabels } from "@/lib/i18n";
import type { MetricLimits } from "@/lib/levels";
import { FALLBACK_THRESHOLDS } from "@/lib/thresholds";

// Every shared course part in every state, with made-up courses and numbers. Pages take the limits from get_dataset_info;
// these are sample limits.

const LIMITS: MetricLimits[] = [
  { metric: "avg_grade", low_max: 6.9, high_min: 9.3, usual: 8.3, decimals: 1, min_sample: 30 },
  { metric: "pass_pct", low_max: 85, high_min: 98, usual: 94, decimals: 0, min_sample: 30 },
  { metric: "rating", low_max: 3.5, high_min: 4.2, usual: 3.9, decimals: 1, min_sample: 30 },
  { metric: "workload", low_max: 3.1, high_min: 3.7, usual: 3.4, decimals: 1, min_sample: 30 },
];
const MIN = FALLBACK_THRESHOLDS.minShareN;
const COUNTS: GradeCounts = { "-3": 210, "00": 630, "02": 440, "4": 780, "7": 1150, "10": 890, "12": 745 };

const HIT: CourseHit = {
  academic_year: "2026/2027",
  avg_grade: 5.3,
  best_value: null,
  campus: null,
  code: "00000",
  department_code: null,
  discontinued: false,
  ects: 5,
  exam_form: [],
  fail_pct: 14,
  feedback: null,
  grade_state: "ok",
  grade_students: 5995,
  grading_scale: "7-step scale",
  language: ["English"],
  learning: null,
  level: ["BSc"],
  motivation: null,
  offered_periods: ["spring"],
  pass_pct: 74,
  rating: 4.1,
  schedule_groups: [["F4A"]],
  slots: ["F4A"],
  students_per_term: 294,
  title_da: "Eksempel på et kursus",
  title_en: "Example of a course about data",
  votes: 1345,
  workload: 3.9,
};
const NONE = { avg_grade: null, pass_pct: null, fail_pct: null, grade_students: null } as const;
const PASS_FAIL: CourseHit = { ...HIT, code: "00001", title_en: "Example project in the summer", offered_periods: ["jun"], slots: [], schedule_groups: [], avg_grade: null, pass_pct: 94, workload: 3.0, rating: 4.5, votes: 212, grading_scale: "pass/fail" };
const NEW: CourseHit = { ...HIT, ...NONE, code: "00002", title_en: "A new example course", grade_state: "no_data", rating: null, votes: null, workload: null, slots: [], schedule_groups: [], level: ["BEng"], ects: 7.5 };
const HIDDEN: CourseHit = { ...HIT, ...NONE, code: "00003", title_en: "Example of a small advanced course with a long title that needs two lines and more", grade_state: "hidden", votes: 12, workload: 3.4, rating: 4.4, level: ["MSc"] };
const NORMAL: CourseHit = { ...HIT, code: "00004", title_en: "Example course nobody finds special", avg_grade: 8.1, pass_pct: 93, workload: 3.4, offered_periods: ["autumn", "spring"], slots: [], schedule_groups: [] };
const PASS_LOW: CourseHit = { ...PASS_FAIL, code: "00007", title_en: "Example of a pass or fail course with a long title that needs two lines", pass_pct: 82, votes: 4, rating: 5 };
const PASS_FEW: CourseHit = { ...PASS_FAIL, code: "00008", title_en: "Example of a pass or fail course with few students", pass_pct: 100, grade_students: 14 };
const FEW: CourseHit = { ...HIT, code: "00005", title_en: "Example with few students", avg_grade: 9.8, grade_students: 18, votes: 9, workload: 2.5 };

function Part({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div data-part={name} className="flex min-w-0 flex-col gap-3">
      <h3 className="text-small text-muted-foreground">{name}</h3>
      {children}
    </div>
  );
}

const Line = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-3">{children}</div>;

export function CoursePartsDemo({ labels, id }: { labels: PartLabels; /** Unique per copy on the page. */ id: string }) {
  const corner = (code: string) => (
    <>
      <button type="button" aria-label="More" className="inline-flex size-(--control-sm) items-center justify-center rounded-md hover:bg-muted">
        <EllipsisIcon aria-hidden strokeWidth={1.75} className="size-5" />
      </button>
      <SaveButton code={code} labels={labels} />
    </>
  );
  const card = { limits: LIMITS, minStudents: MIN, labels };
  const tile = { limits: LIMITS, labels };
  const plan: Record<string, ReactNode> = {
    "0-0": <WeekSlot kind="programme">00001</WeekSlot>,
    "1-0": <WeekSlot kind="foundation">00002</WeekSlot>,
    "2-0": <WeekSlot kind="elective">00003</WeekSlot>,
    "3-0": <WeekSlot kind="planned">00004</WeekSlot>,
    "1-1": <WeekSlot kind="course">00000</WeekSlot>,
    "2-1": <WeekSlot kind="clash">2</WeekSlot>,
    "3-1": <WeekSlot kind="add">00005</WeekSlot>,
  };
  return (
    <div className="flex flex-col gap-10">
      <Part name="Page head">
        <PageHead title="Saved courses" text="They stay in this browser. Sign in to keep them." back={{ href: "#course-parts", text: labels.back }}>
          <a href="#course-parts" className={buttonVariants({ variant: "secondary" })}>
            Clear all
          </a>
          <a href="#course-parts" className={buttonVariants()}>
            Browse courses
          </a>
        </PageHead>
      </Part>
      <Part name="Section head">
        <SectionHead title="What students said">
          <WorkloadTag value={3.9} answers={1318} limits={LIMITS} labels={labels} long />
        </SectionHead>
      </Part>
      <Part name="Course code">
        <Line>
          <CourseCode code="00000" />
          <CourseCode code="00000" dark />
          <CourseCode code="00000" href="#course-parts" />
          <CourseCode code="00000" size="lg" />
        </Line>
      </Part>
      <Part name="Tag">
        {(["filled", "flat"] as const).map((look) => (
          <Line key={look}>
            {(["neutral", "good", "bad", "warning", "outline"] as const).map((tone) => (
              <Badge key={tone} tone={tone} look={look}>
                {tone}
              </Badge>
            ))}
          </Line>
        ))}
      </Part>
      <Part name="Workload tag">
        {(["filled", "flat"] as const).map((look) => (
          <Line key={look}>
            {[2.8, 3.4, 3.9].map((v) => (
              <WorkloadTag key={v} value={v} answers={200} limits={LIMITS} labels={labels} look={look} />
            ))}
            <WorkloadTag value={3.9} answers={200} limits={LIMITS} labels={labels} look={look} long />
            <WorkloadTag value={3.9} answers={12} limits={LIMITS} labels={labels} look={look} />
            <WorkloadTag value={3.9} answers={200} limits={[]} labels={labels} look={look} long />
          </Line>
        ))}
      </Part>
      <Part name="Compared tag">
        {(["filled", "flat"] as const).map((look) => (
          <Line key={look}>
            {[5.3, 8.1, 9.8].map((v) => (
              <ComparedTag key={v} metric="avg_grade" value={v} sample={200} limits={LIMITS} labels={labels} look={look} />
            ))}
            <ComparedTag metric="avg_grade" value={9.8} sample={12} limits={LIMITS} labels={labels} look={look} />
          </Line>
        ))}
      </Part>
      <Part name="Rating, when tag, week mini">
        <Line>
          <Rating value={4.1} votes={1345} minAnswers={MIN} labels={labels} />
          <Rating value={5} votes={4} minAnswers={MIN} labels={labels} />
          <Rating value={null} votes={null} minAnswers={MIN} labels={labels} />
          <WhenTag course={HIT} labels={labels} />
          <WhenTag course={PASS_FAIL} labels={labels} />
          <WhenTag course={NORMAL} labels={labels} />
          <WhenTag course={{ offered_periods: ["autumn"], slots: ["E7", "E1A"] }} labels={labels} />
          <WeekMini cells={[{ day: 1, half: 1 }]} />
          <WeekMini cells={[{ day: 1, half: 2 }]} />
          <WeekMini cells={[]} fullDays />
        </Line>
      </Part>
      <Part name="Needle mark">
        <Line>
          <NeedleMark />
        </Line>
      </Part>
      <Part name="Key">
        <Line>
          <Key mark="passed" value="74%">
            passed
          </Key>
          <Key mark="failed">failed</Key>
          <Key mark="absent">absent</Key>
          <Key mark="less">less time</Key>
          <Key mark="more">more time</Key>
          <Key mark="scale-1">worst</Key>
          <Key mark="scale-2">2</Key>
          <Key mark="scale-3">3</Key>
          <Key mark="scale-4">4</Key>
          <Key mark="scale-5">best</Key>
          <Key mark="programme">programme</Key>
          <Key mark="foundation">foundation</Key>
          <Key mark="elective">electives</Key>
          <Key mark="thesis">thesis</Key>
          <Key mark="light">light course</Key>
          <Key mark="normal">normal course</Key>
          <Key mark="heavy">heavy course</Key>
        </Line>
      </Part>
      <Part name="Grade bars, grade chart">
        <GradeBars counts={COUNTS} labels={labels} />
        <GradeChart view="shown" counts={COUNTS} students={5995} labels={labels} />
        <div className="grid gap-3 xl:grid-cols-2">
          <GradeChart view="pass_fail" counts={null} students={1402} passPct={94} labels={labels} />
          <GradeChart view="few" counts={null} students={4} labels={labels} />
          <GradeChart view="hidden" counts={null} students={null} labels={labels} />
          <GradeChart view="none" counts={null} students={null} labels={labels} />
        </div>
      </Part>
      <Part name="Split bar">
        <SplitBar
          labels={labels}
          parts={[
            { kind: "passed", count: 4436 },
            { kind: "failed", count: 839 },
            { kind: "absent", count: 720 },
          ]}
        />
        <SplitBar
          labels={labels}
          parts={[
            { kind: "less", count: 90 },
            { kind: "expected", count: 420 },
            { kind: "more", count: 808 },
          ]}
        />
      </Part>
      <Part name="Answer row">
        <div>
          <AnswerRow question="I have learned a lot from this course" counts={[40, 65, 185, 610, 418]} minAnswers={MIN} labels={labels} />
          <AnswerRow question="The feedback I got helped me" counts={[150, 230, 420, 340, 170]} minAnswers={MIN} labels={labels} />
          <AnswerRow question="Too few answers for shares" counts={[0, 0, 1, 2, 0]} minAnswers={MIN} labels={labels} />
        </div>
      </Part>
      <Part name="Metric tile">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <MetricTile {...tile} metric="avg_grade" value={5.3} sample={5995} count={4845} view="shown" info={<InfoPopover id={`${id}-avg`} label={labels.metrics.avg_grade}>Sample text.</InfoPopover>} />
          <MetricTile {...tile} metric="pass_pct" value={74} sample={5995} view="shown" />
          <MetricTile {...tile} metric="workload" value={3.9} sample={1318} />
          <MetricTile {...tile} metric="rating" value={4.3} sample={1345} />
          <MetricTile {...tile} metric="avg_grade" value={8.1} sample={600} view="shown" />
          <MetricTile {...tile} metric="workload" value={3.0} sample={600} />
          <MetricTile {...tile} metric="avg_grade" value={9.8} sample={18} view="shown" />
          <MetricTile {...tile} limits={[]} metric="rating" value={4.3} sample={1345} />
          <MetricTile {...tile} metric="avg_grade" value={null} sample={4} view="few" />
          <MetricTile {...tile} metric="rating" value={5} sample={4} view="few" />
          <MetricTile {...tile} metric="avg_grade" value={null} sample={null} view="hidden" />
          <MetricTile {...tile} metric="avg_grade" value={null} sample={1402} view="pass_fail" />
          <MetricTile {...tile} metric="avg_grade" value={null} sample={null} view="none" />
        </div>
      </Part>
      <Part name="Week grid, week slot">
        <WeekGrid className="max-w-[21.5rem]" days={labels.days} caption={labels.periods.spring} evening slot={(day, half) => plan[`${day}-${half}`] ?? <WeekSlot kind="free" />} />
        <WeekGrid
          className="max-w-[21.5rem]"
          days={labels.days}
          slot={(day, half) => (
            <WeekSlotButton kind={day === 1 && half === 1 ? "chosen" : "free"} aria-pressed={day === 1 && half === 1} aria-label={`${labels.days[day]}, ${half ? "13–17" : "8–12"}${day === 1 && half === 1 ? ", On" : ""}`}>
              {day === 1 && half === 1 ? "On" : null}
            </WeekSlotButton>
          )}
        />
      </Part>
      <Part name="Definition row">
        <dl className="flex flex-col gap-2">
          <DefinitionRow name="Exam" value="Written, 4 hours, all aids" />
          <DefinitionRow name="Left out" value={null} />
          <DefinitionRow
            name="Replaces"
            links={[
              { text: "00001", href: "#course-parts-1" },
              { text: "00002", href: "#course-parts-2" },
            ]}
          />
        </dl>
      </Part>
      <Part name="Course link row">
        <div>
          <CourseLinkRow code="00001" title="Example project in the summer" detail="June · 3 weeks" href="#course-parts" />
          <CourseLinkRow code="00004" title="Example course nobody finds special" href="#course-parts" />
        </div>
      </Part>
      <Part name="Course card">
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <CourseCard {...card} c={HIT} counts={COUNTS} corner={corner("00000")} />
          <CourseCard {...card} c={PASS_FAIL} corner={corner("00001")} status="In plan" />
          <CourseCard {...card} c={NEW} corner={corner("00002")} />
          <CourseCard {...card} c={HIDDEN} corner={corner("00003")} />
          <CourseCard {...card} c={NORMAL} counts={{ "-3": 5, "00": 30, "02": 40, "4": 90, "7": 200, "10": 180, "12": 90 }} corner={corner("00004")} because="Most like 00001" />
          <CourseCard {...card} c={PASS_LOW} corner={corner("00007")} because="Most like 00001" />
          <CourseCard {...card} c={PASS_FEW} corner={corner("00008")} />
          <CourseCard {...card} c={FEW} corner={corner("00005")} foot={<span className="text-small">A row of buttons</span>} />
        </ul>
      </Part>
      <Part name="Course row">
        <ul className="max-lg:flex max-lg:flex-col max-lg:gap-2 lg:overflow-hidden lg:rounded-xl lg:border">
          <CourseRow {...card} c={HIT} here />
          <CourseRow {...card} c={NORMAL} because="Most like 00001" />
          <CourseRow {...card} c={PASS_FAIL} />
          <CourseRow {...card} c={PASS_LOW} />
          <CourseRow {...card} c={NEW} />
          <CourseRow {...card} c={HIDDEN} />
          <CourseRow
            {...card}
            c={FEW}
            add={
              <button type="button" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                Add
              </button>
            }
          />
          <CourseRow {...card} c={{ ...HIT, code: "00006" }} chosen />
        </ul>
      </Part>
      <Part name="List end">
        <ListEnd shown={24} total={1761} step={24} href="#course-parts" labels={labels} />
        <ListEnd shown={24} total={1761} step={24} href="#course-parts" state="problem" labels={labels} />
        <ListEnd shown={10} total={10} step={24} labels={labels} />
      </Part>
    </div>
  );
}
