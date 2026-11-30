import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowRightIcon, InfoIcon, LinkIcon, PlusIcon } from "lucide-react";
import { BitGridStrip } from "@/components/bit-grid-strip";
import { CompassMark } from "@/components/compass-mark";
import { GradeDistribution } from "@/components/grade-distribution";
import { MetricTile } from "@/components/metric-tile";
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
  ["card", "bg-card"],
  ["muted", "bg-muted"],
  ["primary", "bg-primary"],
  ["border", "bg-border"],
  ["ring", "bg-ring"],
  ["chart-bar", "bg-chart-bar"],
  ["chart-fail", "bg-chart-fail"],
];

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

/** Renders the same content in the light and the dark theme, side by side. */
function ThemePair({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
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
          <span className="text-caption text-muted-foreground">Sample data</span>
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
        Tokens, type and components for DTU Compass, following the Turing Council brand book. Rules in{" "}
        <code className="font-mono text-caption">docs/design/README.md</code>. All course numbers here are sample data.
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
          Navy carries the layout, white carries the words, colour is a rare accent. Blue and purple are never text on
          navy; orange, green and lilac are never text on white.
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
          </p>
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

      <Section id="primitives" title="Data primitives">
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
    </div>
  );
}
