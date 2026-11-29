import Link from "next/link";
import { GradeDistribution } from "@/components/grade-distribution";
import { SearchForm } from "@/components/search-form";
import { Badge } from "@/components/ui/badge";
import { SAMPLE_COURSE } from "@/lib/sample-data";

const EXAMPLES = ["02105", "01005", "02450"];

const FEATURES = [
  ["Grades", "Distribution per exam term on the 7-step scale, with pass rate and average."],
  ["Evaluations", "What students reported about learning, motivation, feedback and workload."],
  ["Prerequisites", "What you need before you start, linked to each course."],
  ["Plans", "Coming soon: put courses in terms, check clashes and count ECTS."],
] as const;

export default function Home() {
  return (
    <>
      <section className="scheme-dark border-b bg-background text-foreground">
        <div className="mx-auto max-w-6xl px-4 pt-14 pb-14 sm:px-6 md:pt-20 md:pb-20">
          <p className="label-mono text-muted-foreground">For DTU students · by Turing Council</p>
          <h1 className="mt-4 max-w-3xl text-h1 text-balance md:text-display">Know the course before you sign up.</h1>
          <p className="mt-5 max-w-xl text-muted-foreground md:text-lg md:leading-8">
            Grade distributions, course evaluations and prerequisites for DTU courses. Every number shows how many
            students it is based on.
          </p>
          <SearchForm size="lg" className="mt-8 max-w-xl" />
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="label-mono text-muted-foreground">Try</span>
            {EXAMPLES.map((code) => (
              <Badge
                key={code}
                variant="outline"
                render={<Link href={`/search?q=${code}`} />}
                className="h-7 px-2.5 text-foreground"
              >
                {code}
              </Badge>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="whats-here" className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 md:py-20">
        <div className="grid gap-12 md:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] md:gap-16">
          <div>
            <h2 id="whats-here" className="text-h2">What you can look up</h2>
            <dl className="mt-6 border-t">
              {FEATURES.map(([term, text]) => (
                <div key={term} className="grid gap-1 border-b py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
                  <dt className="label-mono pt-1">{term}</dt>
                  <dd className="text-muted-foreground">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="self-start rounded-lg border bg-card p-5">
            <p className="label-mono text-muted-foreground">Example · sample data</p>
            <p className="mt-2 font-semibold">
              <span className="font-mono text-label font-medium tracking-[0.1em]">{SAMPLE_COURSE.code}</span>{" "}
              {SAMPLE_COURSE.title}
            </p>
            <GradeDistribution counts={SAMPLE_COURSE.grades} caption={SAMPLE_COURSE.examTerm} className="mt-5" />
          </div>
        </div>
      </section>
    </>
  );
}
