import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { BitGridStrip } from "@/components/bit-grid-strip";
import { CompassMark, Logo } from "@/components/compass-mark";
import { CompassStills } from "@/components/compass/stills";
import { MetricTile } from "@/components/metric-tile";
import { SearchForm } from "@/components/search-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { SAMPLE_COURSE } from "@/lib/sample-data";
import { EN, makeI18n } from "@/lib/i18n";
import { CourseTransition, TO_COURSE } from "@/components/motion/view-transition";
import { CoursePartsDemo } from "./course-parts-demo";
import { InfoDemo } from "./info-demo";
import { MotionDemo } from "./motion-demo";
import { CompassDemo } from "./compass-demo";
import { COMPASS_SAMPLE } from "./compass-sample";
import { PartsDemo } from "./parts-demo";
import { PlanPartsDemo } from "./plan-parts-demo";
import { PlanWindowsDemo } from "./plan-windows-demo";

export const metadata: Metadata = {
  title: "Styleguide",
  robots: { index: false, follow: false },
};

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
function ThemePair({ children, render, className, stacked }: { children?: ReactNode; /** Content that is not the same in both, e.g. with ids. */ render?: (scheme: "light" | "dark") => ReactNode; className?: string; stacked?: boolean }) {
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
          {render ? render(scheme) : children}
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
        <Badge variant="default">{SAMPLE_COURSE.code}</Badge>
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
          <MetricTile metric="pass_pct" value={90} sample={294} view="shown" limits={[]} labels={EN.parts} />
          <MetricTile metric="avg_grade" value={6.9} sample={294} view="shown" limits={[]} labels={EN.parts} />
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
            <PartsDemo search={EN.t.searchWindow} />
          </ThemePair>
        </div>
      </Section>

      <Section id="info-parts" title="Parts of the text pages">
        <InfoDemo />
      </Section>

      <Section id="components" title="Components">
        <ThemePair>
          <Components />
        </ThemePair>
      </Section>

      <Section id="planner" title="Planner">
        <p className="mb-6 max-w-2xl text-muted-foreground">
          A plan: its head with the degree as a ring, and its semesters. Each part of the degree has its own colour, here and nowhere else.
          Solid is passed, striped is planned, pale is still open, and every part is also written out. The courses are made up. On a phone
          one semester shows at a time.
        </p>
        <ThemePair stacked render={(scheme) => <PlanPartsDemo id={scheme} locale={scheme === "dark" ? "da" : "en"} s={makeI18n(scheme === "dark" ? "da" : "en").t.plan.client} />} />
      </Section>

      <Section id="plan-windows" title="Planner windows">
        <p className="mb-6 max-w-2xl text-muted-foreground">
          What the planner opens: small panels hang on their button, short questions stand in the middle, long lists come in from the side.
          On a phone all of them are sheets from the bottom. English, then Danish.
        </p>
        <div className="flex flex-col gap-4">
          <PlanWindowsDemo locale="en" s={EN.t.plan.windows} />
          <PlanWindowsDemo locale="da" s={makeI18n("da").t.plan.windows} />
        </div>
      </Section>

      <Section id="compass" title="Compass">
        <p className="mb-6 max-w-prose text-muted-foreground">
          The dial of the home page (ADR-012), here with made-up courses. Dots are courses: the department gives the direction, the workload the
          distance and the colour. The server draws it; script makes it answer the pointer, results and scrolling. Under less motion each state is there at once.
        </p>
        <CompassDemo {...COMPASS_SAMPLE} t={{ ...EN.t.compass, card: { ...EN.t.compass.card, few: EN.parts.tile.few, smallSample: EN.parts.smallSample } }}>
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

      <Section id="course-parts" title="Course parts">
        <p className="mb-6 max-w-2xl text-muted-foreground">
          The parts every page with courses is made of, in all their states. Made-up courses and numbers. Light in English, dark in
          Danish.
        </p>
        <ThemePair stacked render={(scheme) => <CoursePartsDemo id={scheme} labels={makeI18n(scheme === "dark" ? "da" : "en").parts} />} />
      </Section>

      <Section id="primitives" title="Bit grid">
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
