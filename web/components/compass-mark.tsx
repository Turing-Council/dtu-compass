import { cn } from "@/lib/utils";

// Same geometry as assets/brand/dtu-compass-mark.svg: 3x3 bit grid, gap = cell/4, radius = 20% of cell.
// Study lines (level 2) at the cardinal points, the white needle (brightest bits) points north-east.
const CELLS: [number, number, string][] = [
  [0, 0, "#17225D"],
  [1, 0, "#441A72"],
  [2, 0, "#FFFFFF"],
  [0, 1, "#8C4840"],
  [1, 1, "#FFFFFF"],
  [2, 1, "#12796B"],
  [0, 2, "#2E386D"],
  [1, 2, "#1B29A4"],
  [2, 2, "#17225D"],
];

/**
 * The DTU Compass product mark, inline so it costs no request.
 * `tile` (default) draws the navy rounded tile for light backgrounds; set `tile={false}` on navy.
 * Decorative by default; pass `title` when the mark stands alone as a link or image.
 */
export function CompassMark({
  tile = true,
  title,
  className,
}: {
  tile?: boolean;
  title?: string;
  className?: string;
}) {
  const area = tile ? 312 : 512;
  const c = area / 3.5;
  const off = (512 - area) / 2;
  return (
    <svg
      viewBox="0 0 512 512"
      className={cn("size-8 shrink-0", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      {tile && <rect width="512" height="512" rx="115" fill="#030F4F" />}
      {CELLS.map(([x, y, fill]) => (
        <rect
          key={`${x}${y}`}
          x={off + x * c * 1.25}
          y={off + y * c * 1.25}
          width={c}
          height={c}
          rx={c * 0.2}
          fill={fill}
        />
      ))}
    </svg>
  );
}
