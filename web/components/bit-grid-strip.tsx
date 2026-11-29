import { cn } from "@/lib/utils";

/** Five intensity levels per study line, 0 to 4 (brand book, 06-pattern). */
const RAMPS = {
  hcai: ["#17225D", "#533046", "#8C4840", "#C55F3A", "#FC7634"],
  mmc: ["#17225D", "#291563", "#441A72", "#5F1F80", "#79238E"],
  as: ["#17225D", "#0C4D5F", "#12796B", "#19A677", "#1FD082"],
  cse: ["#17225D", "#111E81", "#1B29A4", "#2534C8", "#2F3EEA"],
} as const;

export type StudyLine = keyof typeof RAMPS;

const CELL = 10;
const STEP = CELL * 1.25; // gap = cell / 4
const COLS = 64; // enough for one band on a wide screen; the rest is cropped

// Deterministic so server and client agree, and the strip doesn't change between deploys.
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function Band({ line, rows, seed }: { line: StudyLine; rows: number; seed: number }) {
  const rand = mulberry32(seed);
  const ramp = RAMPS[line];
  const cells = [];
  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < rows; y++) {
      const level = Math.min(4, Math.floor(rand() ** 2.2 * 5)); // mostly dim, a few bright bits
      cells.push(
        <rect key={`${x}-${y}`} x={x * STEP} y={y * STEP} width={CELL} height={CELL} rx={CELL * 0.2} fill={ramp[level]} />,
      );
    }
  }
  return (
    <svg
      viewBox={`0 0 ${COLS * STEP - CELL / 4} ${rows * STEP - CELL / 4}`}
      preserveAspectRatio="xMinYMin slice"
      className="block h-full min-w-0 flex-1"
    >
      {cells}
    </svg>
  );
}

/**
 * Decorative bit-grid strip for an edge of the layout (header, hero, footer). Always on navy.
 * `line="council"` shows the four study-line bands, for whole-council content; otherwise one line's ramp.
 * Keep it under a third of the layout and never put text on it. aria-hidden.
 */
export function BitGridStrip({
  line = "council",
  rows = 3,
  seed = 25,
  className,
}: {
  line?: StudyLine | "council";
  rows?: number;
  seed?: number;
  className?: string;
}) {
  const bands: StudyLine[] = line === "council" ? ["hcai", "mmc", "as", "cse"] : [line];
  return (
    <div
      aria-hidden
      className={cn("flex gap-[2.5px] overflow-hidden bg-navy", className)}
      style={{ height: rows * STEP - CELL / 4 }}
    >
      {bands.map((b, i) => (
        <Band key={b} line={b} rows={rows} seed={seed + i} />
      ))}
    </div>
  );
}
