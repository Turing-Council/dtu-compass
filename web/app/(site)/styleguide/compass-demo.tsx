"use client";

import { type ReactNode, useState } from "react";
import { type Chosen, CompassIsland, type CompassLiveProps } from "@/components/compass/island";
import { NeedleText } from "@/components/compass/needle-text";
import { Button } from "@/components/ui/button";

type Props = Pick<CompassLiveProps, "pack" | "departments" | "limits" | "best"> & {
  t: { pointsAt: string; eachDot: string; further: string; card: CompassLiveProps["strings"] };
  children: ReactNode;
};
const STATES: [string, string[]][] = [
  ["At rest", []],
  ["Results", ["00033", "00020", "00041", "00052", "00060", "00310", "00560"]],
  ["Other results", ["00420", "00402", "00433", "00251"]],
];

/** The compass as a page uses it: the page holds the results, and says beside the dial what the needle points at. */
export function CompassDemo({ t, best, children, ...data }: Props) {
  const [results, setResults] = useState<string[]>([]);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const code = chosen?.code ?? results[0] ?? best!;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {STATES.map(([name, codes]) => (
          <Button key={name} variant="outline" size="sm" aria-pressed={codes.join() === results.join()} onClick={() => setResults(codes)}>
            {name}
          </Button>
        ))}
      </div>
      <NeedleText lead={t.pointsAt} code={code} title={chosen?.title ?? null} href={`/course/${code}`} />
      <div className="w-full overflow-clip max-lg:mx-auto max-lg:max-w-97.5 lg:overflow-visible">
        <CompassIsland {...data} best={results[0] ?? best} results={results} courseHref="/course/" strings={t.card} onChoose={setChosen} className="lg:max-w-165">
          {children}
        </CompassIsland>
      </div>
      <p className="text-caption text-muted-foreground">
        {t.eachDot}. {t.further}.
      </p>
    </div>
  );
}
