import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon, InfoIcon, LinkIcon, PlusIcon, SparklesIcon } from "lucide-react";
import { BitGridStrip } from "@/components/bit-grid-strip";
import { CompassMark } from "@/components/compass-mark";
import { CompassStills } from "@/components/compass/stills";
import { CourseRow, CourseRowHeader } from "@/components/course-row";
import { GradeDistribution } from "@/components/grade-distribution";
import { MetricTile } from "@/components/metric-tile";
import type { CourseHit } from "@/lib/api/client";
import { FALLBACK_THRESHOLDS } from "@/lib/thresholds";
import { SearchForm } from "@/components/search-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { SAMPLE_COURSE } from "@/lib/sample-data";
import { EN } from "@/lib/i18n";
import { CourseTransition, TO_COURSE } from "@/components/motion/view-transition";
import { MotionDemo } from "./motion-demo";
import { CompassDemo } from "./compass-demo";
import { COMPASS_SAMPLE } from "./compass-sample";
import { ProgrammeDemo } from "./programme-demo";

export const metadata: Metadata = {
  title: "Styleguide",
  robots: { index: false, follow: false },
};

const GRADED = { one: "graded", other: "graded" };

const PALETTE = [
  ["Navy", "#030F4F"],
  ["Navy 900", "#02092F"],
  ["Navy 700", "#17225D"],
  ["Navy 500", "#2E386D"],
  ["Navy 300", "#8187A7"],
  ["Navy 100", "#DCDDE6"],
  ["Paper", "#F4F4F8"],
  ["White", "#FFFFFF"],
  ["Lilac", "#C3C6EC"],
];

const LINES = [
  ["HCAI", "#FC7634"],
  ["MMC", "#79238E"],
  ["AS", "#1FD082"],
  ["CSE", "#2F3EEA"],
];

const SEMANTIC = [
  ["background", "bg-background"],
  ["glass", "glass"],
  ["glass-hover", "bg-glass-hover"],
  ["surface-raised", "bg-surface-raised"],
  ["card", "bg-card"],
  ["muted", "bg-muted"],
  ["primary", "bg-primary"],
  ["border", "bg-border"],
  ["ring", "bg-ring"],
  ["chart-bar", "bg-chart-bar"],
  ["chart-fail", "bg-chart-fail"],
  ["error", "bg-error"],
];

const RADII = [
  ["Card · 16 px", "rounded-lg"],
  ["Input, tag · 8 px", "rounded-md"],
  ["Button, chip · pill", "rounded-full"],
];

/** A fictional search hit (the made-up 00000 course), so the row specimen never shows a real course's numbers. */
const SAMPLE_HIT: CourseHit = {
  academic_year: "2026/2027",
  avg_grade: 6.9,
  best_value: null,
  campus: null,
  code: SAMPLE_COURSE.code,
  department_code: null,
  discontinued: false,
  ects: SAMPLE_COURSE.ects,
  exam_form: [],
  fail_pct: 10,
  feedback: null,
  grade_state: "ok",
  grading_scale: "7-step scale",
  language: ["English"],
  learning: null,
  level: ["BSc"],
  motivation: null,
  offered_periods: ["autumn"],
  pass_pct: 90,
  rating: 4.1,
  schedule_groups: [],
  slots: [],
  students_per_term: 294,
  title_da: null,
  title_en: SAMPLE_COURSE.title,
  votes: 812,
  workload: 3.2,
};

const TYPE = [
  ["Display", "text-display", "Poppins Bold 64/64 −3%", "Know the course"],
  ["H1", "text-h1", "Poppins Bold 40/44 −2%", "Example course"],
  ["H2", "text-h2", "Poppins SemiBold 28/34 −1%", "Grade distribution"],
  ["Body", "text-body", "Poppins Regular 16/26", "Every number shows how many students it is based on."],
  ["Caption", "text-caption", "Poppins Medium 13/18", "Exam term · 294 students"],
  ["Label", "label-mono", "JetBrains Mono Medium 12/16 caps +10%", "12 Nov · 18:00 · Building 324"],
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t py-10 md:py-14">
      <h2 id={id} className="text-h2">
        {title}
      </h2>
      <div className="mt-6">{children}</div>
    </section>
  );
}

/** Renders the same content in the light and the dark theme, side by side (`stacked`: one above the other, for wide specimens). */
function ThemePair({ children, className, stacked }: { children: ReactNode; className?: string; stacked?: boolean }) {
  return (
    <div className={cn("grid gap-4", !stacked && "lg:grid-cols-2")}>
      {(["light", "dark"] as const).map((scheme) => (
        <div
          key={scheme}
          className={cn(
            scheme === "light" ? "scheme-light" : "scheme-dark",
            "min-w-0 rounded-lg border bg-background p-4 text-foreground sm:p-6",
            className,
          )}
        >
          <p className="label-mono mb-4 text-muted-foreground">{scheme === "light" ? "Light · paper" : "Dark · navy"}</p>
          {children}
        </div>
      ))}
    </div>
  );
}

function Swatch({ name, hex }: { name: string; hex: string }) {
  return (
    <div className="min-w-0">
      <div className="h-14 rounded-md border" style={{ background: hex }} />
      <p className="mt-2 text-caption">{name}</p>
      <p className="label-mono text-muted-foreground">{hex}</p>
    </div>
  );
}

function Components() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap gap-2">
        <Button>
          <PlusIcon aria-hidden /> Add to plan
        </Button>
        <Button variant="outline">Compare</Button>
        <Button variant="secondary">Share</Button>
        <Button variant="ghost">Cancel</Button>
        <Button variant="link">
          Methodology <ArrowRightIcon aria-hidden />
        </Button>
        <Button variant="destructive">Remove</Button>
        <Button variant="assistant">
          <SparklesIcon aria-hidden /> Ask the assistant
        </Button>
      </div>
      <div className="flex flex-col gap-3">
        {/* A specimen, shown once per theme: hidden from AT and inert, so the page keeps one search landmark (the header's). */}
        <div aria-hidden inert>
          <SearchForm />
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-caption">Plan name</span>
          <Input defaultValue="BSc Software Technology, start 2027" />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge>{SAMPLE_COURSE.code}</Badge>
        <Badge variant="secondary">7.5 ECTS</Badge>
        <Badge variant="outline">Autumn</Badge>
        <Badge variant="success">Prerequisites met</Badge>
        <Badge variant="warning">Clash · Mon 8–12</Badge>
        <Badge variant="destructive">Missing 01005</Badge>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge variant="neutral">7.5 ECTS</Badge>
        <Badge variant="hcai">HCAI</Badge>
        <Badge variant="mmc">MMC</Badge>
        <Badge variant="as">AS</Badge>
        <Badge variant="cse">CSE</Badge>
      </div>
      <Card>
        <CardHeader>
          <p className="label-mono text-muted-foreground">
            {SAMPLE_COURSE.code} · {SAMPLE_COURSE.ects} ECTS · {SAMPLE_COURSE.level}
          </p>
          <CardTitle>{SAMPLE_COURSE.title}</CardTitle>
          <CardDescription>Autumn · Mon 8–12 · written exam, 4 hours, all aids.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-2">
          <MetricTile label="Pass rate" value="90" unit="%" sampleSize={294} sampleUnit={GRADED} thresholds={FALLBACK_THRESHOLDS} />
          <MetricTile label="Avg grade" value="6.9" sampleSize={294} sampleUnit={GRADED} thresholds={FALLBACK_THRESHOLDS} />
        </CardContent>
        <CardFooter className="justify-between gap-2">
          <span className="text-caption text-muted-foreground">Sample data · sections split by 1px dividers</span>
          <Button size="sm">
            <PlusIcon aria-hidden /> Add to plan
          </Button>
        </CardFooter>
      </Card>
      <div className="flex flex-wrap items-center gap-2 text-caption">
        Rating 4.1 / 5
        {/* Explanations use a Popover (tap, keyboard and screen reader friendly). */}
        <Popover>
          <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="How the rating is calculated" />}>
            <InfoIcon aria-hidden />
          </PopoverTrigger>
          <PopoverContent align="start">
            <PopoverTitle className="font-medium">How the rating is calculated</PopoverTitle>
            <PopoverDescription>Mean of the learning, motivation and feedback answers across 812 responses (sample data).</PopoverDescription>
          </PopoverContent>
        </Popover>
        {/* Tooltips only repeat an accessible name. */}
        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Copy link" />}>
            <LinkIcon aria-hidden />
          </TooltipTrigger>
          <TooltipContent>Copy link</TooltipContent>
        </Tooltip>
      </div>
      <Tabs defaultValue="grades">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="grades">Grades</TabsTrigger>
          <TabsTrigger value="reviews">Reviews</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="text-muted-foreground">
          Design and analysis of algorithms and data structures.
        </TabsContent>
        <TabsContent value="grades">
          <GradeDistribution grades={SAMPLE_COURSE.grades} caption={SAMPLE_COURSE.caption} thresholds={FALLBACK_THRESHOLDS} />
        </TabsContent>
        <TabsContent value="reviews" className="text-muted-foreground">
          Evaluation distributions go here.
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function StyleguidePage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 md:py-14">
      <p className="label-mono text-muted-foreground">Design system · not indexed</p>
      <h1 className="mt-3 text-h1">Styleguide</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground">
        Tokens, type and components for DTU Compass: the look in <code className="font-mono text-caption">DESIGN.md</code>,
        brand rules in <code className="font-mono text-caption">docs/design/README.md</code>. All course numbers here are
        sample data.
      </p>

      <Section id="mark" title="Mark">
        <div className="flex flex-wrap items-center gap-6">
          <CompassMark className="size-24" title="DTU Compass" />
          <CompassMark className="size-12" />
          <CompassMark small className="size-8" />
          <CompassMark small className="size-4" />
          <div className="scheme-dark flex items-center gap-3 rounded-lg bg-background px-5 py-4 text-foreground">
            <CompassMark tile={false} small className="size-7" />
            <span className="font-semibold tracking-[-0.01em]">DTU Compass</span>
          </div>
        </div>
        <p className="mt-4 max-w-2xl text-caption font-normal text-muted-foreground">
          Draft pending brand approval (#26). At 32 px and below the simplified drawing is used (
          <code className="font-mono">small</code>).
        </p>
      </Section>

      <Section id="colour" title="Colour">
        <p className="max-w-2xl text-muted-foreground">
          A navy 900 canvas with a soft aurora and a faint dot grid, glass surfaces, white and lilac text. Study-line
          colours are small accents. Blue and purple are never text on navy; orange, green and lilac are never text on
          white.
        </p>
        <div className="mt-6 grid grid-cols-3 gap-4 sm:grid-cols-5 lg:grid-cols-9">
          {PALETTE.map(([n, h]) => (
            <Swatch key={n} name={n} hex={h} />
          ))}
        </div>
        <p className="label-mono mt-8 mb-3 text-muted-foreground">Study lines · accents only</p>
        <div className="grid grid-cols-4 gap-4 lg:w-1/2">
          {LINES.map(([n, h]) => (
            <Swatch key={n} name={n} hex={h} />
          ))}
        </div>
        <p className="label-mono mt-8 mb-3 text-muted-foreground">Semantic tokens</p>
        <ThemePair>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {SEMANTIC.map(([n, cls]) => (
              <div key={n} className="min-w-0">
                <div className={cn("h-10 rounded-md border", cls)} />
                <p className="mt-1.5 font-mono text-label break-all">{n}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-caption">
            <span>Foreground</span>
            <span className="text-muted-foreground">Muted</span>
            <span className="text-link underline">Link</span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-success" /> Success
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-warning" /> Warning
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full bg-error" /> Error
            </span>
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {RADII.map(([n, cls]) => (
              <div key={n} className={cn("glass border px-4 py-3 text-caption", cls)}>
                {n}
              </div>
            ))}
            <a href="#colour" className="glass rounded-lg border px-4 py-3 text-caption transition-colors hover:border-border-hover hover:bg-glass-hover">
              Hover or focus me
            </a>
          </div>
        </ThemePair>
      </Section>

      <Section id="type" title="Type">
        <div className="divide-y border-y">
          {TYPE.map(([name, cls, spec, sample]) => (
            <div key={name} className="grid gap-2 py-5 md:grid-cols-[12rem_1fr] md:gap-8">
              <div>
                <p className="text-caption">{name}</p>
                <p className="label-mono text-muted-foreground">{spec}</p>
              </div>
              <p className={cn(cls, cls === "text-display" && "text-h1 md:text-display", "min-w-0 break-words")}>{sample}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section id="components" title="Components">
        <ThemePair>
          <Components />
        </ThemePair>
      </Section>

      <Section id="programme" title="Programme progress">
        <p className="max-w-2xl text-muted-foreground">
          The programme ring and the requirements panel (ADR-014). DTU&apos;s four category colours appear here and nowhere
          else: solid is passed, hatched is planned, grey is still open, and every segment is also written out. Sample
          data.
        </p>
        <div className="mt-6">
          <ThemePair>
            <ProgrammeDemo s={EN.t.plan.client} />
          </ThemePair>
        </div>
      </Section>

      <Section id="compass" title="Compass">
        <p className="mb-6 max-w-prose text-muted-foreground">
          The dial of the home page (ADR-012), here with made-up courses. Dots are courses: the department gives the direction, the workload the
          distance and the colour. The server draws it; script makes it answer the pointer, results and scrolling. Under less motion each state is there at once.
        </p>
        <CompassDemo {...COMPASS_SAMPLE} t={EN.t.compass}>
          <CompassStills {...COMPASS_SAMPLE} results={[]} />
        </CompassDemo>
      </Section>

      <Section id="motion" title="Loading and motion">
        <p className="max-w-2xl text-muted-foreground">
          Skeletons (<code className="font-mono text-caption">skeleton</code>) keep the final size and label and shimmer
          slowly; tiles reveal (<code className="font-mono text-caption">reveal</code> with{" "}
          <code className="font-mono text-caption">--i</code>) 60 ms apart. Both are off under reduced motion.
        </p>
        <div className="mt-6">
          <ThemePair>
            <div aria-hidden className="glass flex flex-col gap-3 rounded-lg border p-4">
              <p className="label-mono text-muted-foreground">Grade distribution</p>
              <div className="flex h-24 items-end gap-2">
                {[20, 35, 55, 80, 95, 70, 45].map((h) => (
                  <div key={h} className="skeleton flex-1" style={{ height: `${h}%` }} />
                ))}
              </div>
              <div className="skeleton h-4 w-1/3" />
            </div>
          </ThemePair>
        </div>
      </Section>

      <Section id="primitives" title="Data primitives">
        <ThemePair stacked className="mb-4">
          <CourseRowHeader />
          <ol>
            <CourseRow c={SAMPLE_HIT} thresholds={FALLBACK_THRESHOLDS} plainLink />
          </ol>
        </ThemePair>
        <ThemePair>
          <div className="grid grid-cols-2 gap-2">
            <MetricTile label="Rating" value="4.1" unit="/ 5" sampleSize={812} detail="Top 20% in department" thresholds={FALLBACK_THRESHOLDS} />
            <MetricTile label="Pass rate" value="90" unit="%" sampleSize={294} sampleUnit={GRADED} thresholds={FALLBACK_THRESHOLDS} />
            <MetricTile label="Workload" value="High" sampleSize={1} thresholds={FALLBACK_THRESHOLDS} />
            <MetricTile label="Avg grade" value={null} sampleSize={null} missing="hidden" thresholds={FALLBACK_THRESHOLDS} />
            <MetricTile label="Rating" value={null} sampleSize={null} className="col-span-2 sm:col-span-1" thresholds={FALLBACK_THRESHOLDS} />
          </div>
          <GradeDistribution grades={SAMPLE_COURSE.grades} caption="Sample data · 7-step scale" className="mt-8" thresholds={FALLBACK_THRESHOLDS} />
          <GradeDistribution passFail={{ passed: 12, failed: 3 }} caption="Sample data · pass/fail only" className="mt-8" thresholds={FALLBACK_THRESHOLDS} />
          <GradeDistribution hidden caption="Hidden (3 or fewer students)" className="mt-8" thresholds={FALLBACK_THRESHOLDS} />
          <GradeDistribution grades={null} caption="No data" className="mt-8" thresholds={FALLBACK_THRESHOLDS} />
        </ThemePair>
        <p className="label-mono mt-8 mb-3 text-muted-foreground">Bit grid strip · decorative, along an edge</p>
        <div className="flex flex-col gap-3">
          <BitGridStrip rows={4} className="rounded-md" />
          <div className="grid gap-3 sm:grid-cols-4">
            {(["hcai", "mmc", "as", "cse"] as const).map((l) => (
              <BitGridStrip key={l} line={l} className="rounded-md" />
            ))}
          </div>
        </div>
      </Section>

      <Section id="motion-primitives" title="Motion">
        <p className="mb-6 max-w-prose text-muted-foreground">
          The primitives in components/motion (ADR-015, docs/design/ui-craft-guidelines.md). All of them are CSS, rAF or WAAPI, so they
          are safe on first-load routes; `motion` itself only loads inside lazy islands. Turn on reduced motion to check that nothing
          moves while every state still shows.
        </p>
        <MotionDemo t={EN.t.common} />
        <div className="mt-4 flex flex-col gap-3 rounded-lg border p-4">
          <p className="label-mono text-muted-foreground">T2 View transition: card → course hero</p>
          {/* The spike for docs/design/view-transitions.md: a soft navigation with the `to-course` type morphs these two parts. */}
          <Link href="/styleguide/transition" transitionTypes={[TO_COURSE]} className="flex w-fit flex-col gap-1 rounded-lg border bg-card p-4 hover:border-border-strong">
            <CourseTransition code={SAMPLE_COURSE.code} part="code">
              <span className="label-mono w-fit rounded-md bg-muted px-2 py-1 text-muted-foreground">{SAMPLE_COURSE.code}</span>
            </CourseTransition>
            <CourseTransition code={SAMPLE_COURSE.code} part="title">
              <span className="w-fit text-body font-medium">{SAMPLE_COURSE.title}</span>
            </CourseTransition>
          </Link>
          <p className="text-caption text-muted-foreground">Open it: the code chip and the title grow into the hero. Under reduced motion the page just swaps.</p>
        </div>
      </Section>
    </div>
  );
}
