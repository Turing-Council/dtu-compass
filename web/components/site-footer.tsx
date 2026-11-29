import { BitGridStrip } from "@/components/bit-grid-strip";

const fmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/**
 * Global footer: always navy. Turing Council endorsement (the real kit lockup), data freshness, links.
 * `dataAsOf` is the dataset's ISO date (`get_dataset_info`); `null` hides the line until data exists.
 * `strip={false}` drops the bit grid on pages that already show one (home hero), so it never repeats.
 */
export function SiteFooter({ dataAsOf, strip = true }: { dataAsOf: string | null; strip?: boolean }) {
  return (
    <footer className={`scheme-dark mt-auto bg-background text-foreground ${strip ? "" : "border-t"}`}>
      {strip && <BitGridStrip />}
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 md:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-4">
          <p className="label-mono text-muted-foreground">DTU Compass is made by</p>
          {/* Turing Council lockup from the brand kit (02-lockup), never redrawn. Min width 120 px. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, next/image would add client JS */}
          <img src="/brand/tc-lockup-horizontal-dark.svg" alt="Turing Council" width={140} height={60} />
          <p className="max-w-md text-caption font-normal text-muted-foreground">
            Course information comes from kurser.dtu.dk. Grades and evaluations show their sample size and date.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-col gap-2 text-caption">
            <li>
              <a href="https://github.com/Turing-Council/dtu-compass" className="underline-offset-4 hover:underline">
                Source on GitHub
              </a>
            </li>
            <li>
              <a href="/connect" className="underline-offset-4 hover:underline">
                Use it from your AI assistant
              </a>
            </li>
            <li>
              <a href="https://kurser.dtu.dk" className="underline-offset-4 hover:underline">
                kurser.dtu.dk
              </a>
            </li>
          </ul>
        </nav>
      </div>
      {dataAsOf && (
        <div className="border-t">
          <p className="label-mono mx-auto max-w-6xl px-4 py-4 text-muted-foreground sm:px-6">
            Data as of <time dateTime={dataAsOf}>{fmt.format(new Date(dataAsOf))}</time>
          </p>
        </div>
      )}
    </footer>
  );
}
