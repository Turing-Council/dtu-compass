import { cn } from "@/lib/utils";

export type StudyLine = "hcai" | "mmc" | "as" | "cse";

const HEIGHT = { 3: 35, 4: 47.5 } as const; // rows * 12.5 - 2.5 (cell 10, gap 2.5)

/**
 * Decorative bit-grid strip for an edge of the layout (hero, footer). Always on navy.
 * `line="council"` shows the four study-line bands, for whole-council content; otherwise one line.
 * Drawn from static files in public/brand/ (scripts/bitgrid.mjs), repeated horizontally.
 * Keep it under a third of the layout and never put text on it. aria-hidden.
 */
export function BitGridStrip({
  line = "council",
  rows = 3,
  className,
}: {
  line?: StudyLine | "council";
  rows?: 3 | 4;
  className?: string;
}) {
  const bands: StudyLine[] = line === "council" ? ["hcai", "mmc", "as", "cse"] : [line];
  return (
    <div aria-hidden className={cn("flex gap-[2.5px] overflow-hidden bg-navy", className)} style={{ height: HEIGHT[rows] }}>
      {bands.map((b) => (
        <div
          key={b}
          className="min-w-0 flex-1 bg-repeat-x"
          style={{ backgroundImage: `url(/brand/bitgrid-${b}-${rows}.svg)`, backgroundSize: "auto 100%" }}
        />
      ))}
    </div>
  );
}
