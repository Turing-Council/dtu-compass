import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { BitGridStrip } from "@/components/bit-grid-strip";
import { CompassMark, Logo } from "@/components/compass-mark";
import { CompassStills } from "@/components/compass/stills";
import { CourseRow, CourseRowHeader } from "@/components/course-row";
import { GradeDistribution } from "@/components/grade-distribution";
import { Toaster } from "@/components/toast";
import { MetricTile } from "@/components/metric-tile";
import type { CourseHit } from "@/lib/api/client";
import { FALLBACK_THRESHOLDS } from "@/lib/thresholds";
import { SearchForm } from "@/components/search-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { SAMPLE_COURSE } from "@/lib/sample-data";
import { EN } from "@/lib/i18n";
import { CourseTransition, TO_COURSE } from "@/components/motion/view-transition";
import { MotionDemo } from "./motion-demo";
import { CompassDemo } from "./compass-demo";
import { COMPASS_SAMPLE } from "./compass-sample";
import { PartsDemo } from "./parts-demo";
import { ProgrammeDemo } from "./programme-demo";

export const metadata: Metadata = {
  title: "Styleguide",
  robots: { index: false, follow: false },
};

const GRADED = { one: "graded", other: "graded" };

const SEMANTIC = [
  ["background", "bg-background"],
  ["card", "bg-card"],
  ["muted", "bg-muted"],
  ["accent", "bg-accent"],
  ["field", "bg-field"],
  ["inverse", "bg-inverse"],
  ["footer", "bg-footer"],
  ["primary", "bg-primary"],
  ["primary-hover", "bg-primary-hover"],
  ["border", "bg-border"],
  ["border-strong", "bg-border-strong"],
  ["border-float", "bg-border-float"],
  ["input", "bg-input"],
  ["good", "bg-good"],
  ["good-surface", "bg-good-surface"],
  ["bad", "bg-bad"],
  ["bad-surface", "bg-bad-surface"],
  ["check", "bg-check"],
  ["check-surface", "bg-check-surface"],
  ["star", "bg-star"],
  ["chart-pass", "bg-chart-pass"],
  ["chart-fail", "bg-chart-fail"],
  ["chart-absent", "bg-chart-absent"],
  ["chart-normal", "bg-chart-normal"],
  ["chart-track", "bg-chart-track"],
  ["cat-programme", "bg-cat-programme"],
  ["cat-foundation", "bg-cat-foundation"],
  ["cat-elective", "bg-cat-elective"],
  ["cat-thesis", "bg-cat-thesis"],
];

const RADII = [
  ["Card · 12 px", "rounded-xl"],
  ["Button, field, chip · 8 px", "rounded-md"],
  ["Window · 14 px", "rounded-2xl"],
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
  grade_students: 1176,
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
  ["Display", "text-display", "Outfit 600", "Know the course"],
  ["Title", "text-title", "Outfit 600", "Example course"],
  ["Section", "text-section", "Outfit 600", "Grade distribution"],
  ["Card title", "text-card-title", "Outfit 600", "Name your plan"],
  ["Number", "text-number", "Inter 600", "6.9"],
  ["Small number", "text-number-sm", "Inter 600", "90%"],
  ["Course name", "text-course", "Inter 600", "Example course"],
  ["Body", "text-body", "Inter 400", "Every number shows how many students it is based on."],
  ["Button", "text-button", "Inter 600", "Add to plan"],
  ["Detail", "text-detail", "Inter 400", "Autumn, Monday 8 to 12"],
  ["Small", "text-small", "Inter 400", "294 students"],
  ["Tiny", "text-tiny", "Inter 400", "⌘K"],
  ["Code", "font-mono text-code", "JetBrains Mono 400", "https://example.org/mcp"],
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
          <p className="label-mono mb-4 text-muted-foreground">{scheme === "light" ? "Light" : "Dark"}</p>
          {children}
        </div>
      ))}
    </div>
  );
}

function Components() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        {/* A specimen, shown once per theme: hidden from AT and inert, so the page keeps one search landmark (the header's). */}
        <div aria-hidden inert>
          <SearchForm />
        </div>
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
          <Logo />
          <div className="scheme-dark rounded-lg bg-background px-5 py-4 text-foreground">
            <Logo on="footer" />
          </div>
        </div>
        <p className="mt-4 max-w-2xl text-caption font-normal text-muted-foreground">
          The colours come from the theme. Icon files up to 32 px use a small drawing with a thicker ring and a wider needle
          (<code className="font-mono">app/icon.svg</code>).
        </p>
      </Section>

      <Section id="colour" title="Colour">
        <p className="mb-6 max-w-2xl text-muted-foreground">
          The values are in <code className="font-mono text-code">app/tokens.css</code>, with what each one is for. Red is for what you
          press and for where you are. Blue is good or information, orange is bad or heavy, yellow is a warning.
        </p>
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
              <p className={cn(cls, "min-w-0 break-words")}>{sample}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section id="parts" title="Parts">
        <p className="max-w-2xl text-muted-foreground">
          The plain parts, each with its states. Hover and focus are live. Menus, lists, windows and messages open in the theme of
          the page: change it in the header.
        </p>
        <div className="mt-6">
          <ThemePair>
            <PartsDemo />
          </ThemePair>
        </div>
        <Toaster label="Messages" />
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
