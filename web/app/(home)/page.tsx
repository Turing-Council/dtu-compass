import type { Metadata } from "next";
import { SparklesIcon } from "lucide-react";
import { AskAssistant } from "@/components/ask-assistant";
import { HeroStack } from "@/components/hero-stack";
import { SearchForm } from "@/components/search-form";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ects } from "@/lib/format";
import { getI18n } from "@/lib/i18n-server";
import { SAMPLE_PLAN } from "@/lib/sample-data";
import { alternates } from "@/lib/seo";
import { cn } from "@/lib/utils";

const EXAMPLES = ["02105", "01005", "02450"];

export async function generateMetadata(): Promise<Metadata> {
  const { locale, t } = await getI18n();
  return {
    title: { absolute: "DTU Compass" },
    description: t.siteDescription,
    alternates: alternates(locale, "/"),
  };
}

export default async function Home() {
  const i18n = await getI18n();
  const { t, tag, href } = i18n;
  const h = t.home;
  const accented = h.h1.endsWith(h.h1Accent);
  return (
    <>
      <section className="mx-auto grid w-full max-w-7xl gap-12 px-4 pt-12 pb-16 sm:px-6 md:pt-20 md:pb-24 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:gap-10">
        <div>
          <p className="glass label-mono inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-muted-foreground">
            <span aria-hidden className="size-1.5 rounded-full bg-glow shadow-[0_0_8px_var(--glow)]" />
            {h.eyebrow}
          </p>
          <h1 className="mt-6 text-h1 text-balance md:text-display">
            {accented ? h.h1.slice(0, -h.h1Accent.length) : h.h1}
            {accented && <span className="bg-linear-to-r from-link to-foreground bg-clip-text text-transparent forced-colors:bg-none forced-colors:text-[CanvasText]">{h.h1Accent}</span>}
          </h1>
          <p className="mt-6 max-w-xl text-body text-muted-foreground">{h.lead}</p>
          <SearchForm size="lg" className="mt-8 max-w-xl" i18n={i18n} />
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <AskAssistant href={href("/connect")} studentHref={href("/plan")} className={cn(buttonVariants({ variant: "assistant", size: "sm" }), "mr-2")}>
              <SparklesIcon aria-hidden />
              {h.askAssistant}
            </AskAssistant>
            <span className="label-mono text-muted-foreground">{h.try}</span>
            {EXAMPLES.map((code) => (
              // Plain links: nothing is prefetched, so the home page ships no router code for them.
              <Badge key={code} variant="neutral" render={<a href={href(`/search?q=${code}`)} />} className="h-8 px-2.5">
                {code}
              </Badge>
            ))}
            <a href={href("/random")} className="ml-2 inline-flex min-h-6 items-center text-caption underline underline-offset-4">
              {h.surprise}
            </a>
          </div>
        </div>
        <HeroStack i18n={i18n} />
      </section>

      <section aria-labelledby="whats-here" className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 md:pb-24">
        <h2 id="whats-here" className="text-h2">
          {h.whatH}
        </h2>
        <ul className="mt-8 grid gap-4 md:grid-cols-3">
          {h.features.map(([term, text]) => (
            <li key={term} className="glass rounded-lg border p-6">
              <h3 className="text-lg font-semibold tracking-[-0.01em]">{term}</h3>
              <p className="mt-2 text-muted-foreground">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="how" className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 md:pb-24">
        <h2 id="how" className="text-h2">
          {h.howH}
        </h2>
        <ol className="relative mt-8 grid gap-8 md:grid-cols-3 md:gap-6">
          <span aria-hidden className="absolute bg-border-strong max-md:top-4 max-md:bottom-4 max-md:left-[1.125rem] max-md:w-px md:top-[1.125rem] md:right-6 md:left-[1.125rem] md:h-px" />
          {h.steps.map(([title, text], i) => (
            <li key={title} className="relative flex gap-4 md:block">
              <span aria-hidden className="label-mono relative z-10 grid size-9 shrink-0 place-items-center rounded-full border border-border-strong bg-popover shadow-[0_0_20px_-6px_var(--glow)]">
                {i + 1}
              </span>
              <div className="md:mt-5">
                <h3 className="text-lg font-semibold tracking-[-0.01em]">{title}</h3>
                <p className="mt-1 text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Below the fold: the browser skips rendering it until it scrolls near (no JS, no layout shift). */}
      <section aria-labelledby="planner" className="mx-auto w-full max-w-7xl px-4 pb-20 [contain-intrinsic-size:auto_34rem] [content-visibility:auto] sm:px-6 md:pb-28">
        <div className="grid gap-4 md:grid-cols-2 md:items-end md:gap-12">
          <div>
            <p className="label-mono text-muted-foreground">{h.plannerEyebrow}</p>
            <h2 id="planner" className="mt-2 text-h2">
              {h.plannerH}
            </h2>
          </div>
          <p className="text-muted-foreground">{h.plannerLead}</p>
        </div>
        <div className="glass mt-8 rounded-lg border p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-3 border-b pb-4">
            <p className="label-mono">{h.plannerTitle}</p>
            <Badge variant="neutral">{h.plannerTotal.replace("{n}", ects(SAMPLE_PLAN.flat().reduce((sum, [, e]) => sum + e, 0), tag) ?? "")}</Badge>
            <Badge variant="outline" className="ml-auto">
              {h.sampleBadge}
            </Badge>
          </div>
          <ol className="relative mt-6 grid gap-8 md:grid-cols-3 md:gap-6">
            <span aria-hidden className="absolute bg-gradient-to-r from-transparent via-border-strong to-transparent max-md:hidden md:top-[0.4375rem] md:right-0 md:left-0 md:h-px" />
            {SAMPLE_PLAN.map((courses, n) => (
              <li key={n}>
                <div className="relative flex items-center gap-3">
                  <span aria-hidden className="relative z-10 size-3.5 rounded-full bg-glow shadow-[0_0_14px_var(--glow)]" />
                  <p className="label-mono rounded-full border border-border-strong bg-popover px-3 py-1">
                    {h.semester.replace("{n}", String(n + 1))} · {h.plannerTotal.replace("{n}", ects(courses.reduce((sum, [, e]) => sum + e, 0), tag) ?? "")}
                  </p>
                </div>
                <ul className="mt-5 flex flex-col gap-2.5">
                  {courses.map(([code, e], j) => (
                    <li key={code} className="rounded-lg border bg-glass-hover p-3.5">
                      <p className="flex items-center justify-between gap-2">
                        <span className="label-mono inline-flex items-center gap-2">
                          <span aria-hidden className="size-2 rounded-full bg-glow" />
                          {code}
                        </span>
                        <Badge variant="neutral">{ects(e, tag)} ECTS</Badge>
                      </p>
                      <p className="mt-1.5 font-medium">{`${h.sampleTitle} ${String.fromCharCode(65 + SAMPLE_PLAN.slice(0, n).flat().length + j)}`}</p>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
          <div className="mt-6 border-t pt-4">
            <a href={href("/plan")} className={cn(buttonVariants({ variant: "secondary" }), "border-border-strong")}>
              {h.planLink}
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
