import { BitGridStrip } from "@/components/bit-grid-strip";
import { GradeDistribution } from "@/components/grade-distribution";
import { SearchForm } from "@/components/search-form";
import { Badge } from "@/components/ui/badge";
import { SAMPLE_COURSE } from "@/lib/sample-data";

const EXAMPLES = ["02105", "01005", "02450"];

const FEATURES = [
  ["Grades", "Distribution per exam term on the 7-step scale or pass/fail, with how many students each is based on."],
  ["Evaluations", "What students reported about learning, motivation, feedback and workload."],
  ["Prerequisites", "What you need before you start, linked to each course."],
] as const;

export default function Home() {
  return (
    <>
      <section className="scheme-dark bg-background text-foreground">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 pt-12 pb-14 sm:px-6 md:pt-20 md:pb-20 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-16">
          <div>
            <p className="label-mono text-muted-foreground">For DTU students · by Turing Council</p>
            <h1 className="mt-4 text-h1 text-balance md:text-display">Know the course before you sign up.</h1>
            <p className="mt-5 max-w-xl text-muted-foreground">
              Grade distributions, course evaluations and prerequisites for DTU courses. Every number shows how many
              students it is based on.
            </p>
            <SearchForm size="lg" className="mt-8 max-w-xl" />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="label-mono text-muted-foreground">Try</span>
              {EXAMPLES.map((code) => (
                // Plain links: nothing is prefetched, so the home page ships no router code for them.
                <Badge key={code} variant="outline" render={<a href={`/search?q=${code}`} />} className="h-8 px-2.5">
                  {code}
                </Badge>
              ))}
              <a href="/random" className="ml-2 text-caption underline underline-offset-4">
                Surprise me
              </a>
            </div>
          </div>
          <div className="self-start rounded-lg border bg-card p-5 lg:mt-2">
            <p className="font-semibold">
              <span className="label-mono">{SAMPLE_COURSE.code}</span> {SAMPLE_COURSE.title}
            </p>
            <GradeDistribution grades={SAMPLE_COURSE.grades} caption={SAMPLE_COURSE.caption} className="mt-5" />
          </div>
        </div>
        <BitGridStrip />
      </section>

      <section aria-labelledby="whats-here" className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 md:py-20">
        <h2 id="whats-here" className="text-h2">
          What you can look up
        </h2>
        <dl className="mt-6 max-w-3xl border-t">
          {FEATURES.map(([term, text]) => (
            <div key={term} className="grid gap-1 border-b py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
              <dt className="label-mono pt-1">{term}</dt>
              <dd className="text-muted-foreground">{text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
