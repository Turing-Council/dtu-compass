import { cn } from "@/lib/utils";

// Same geometry as assets/brand/dtu-compass-mark*.svg (512 box): the four study lines as isometric
// tiles at the cardinal points (cube-top order), and a one-ended needle on the 30° isometric axis,
// split into a white and a lilac facet like the cube's lit and shaded faces.
const FULL: [string, string][] = [
  ["M247.3,69.7Q256,64.7 264.7,69.7L315.3,99Q324,104 315.3,109L264.7,138.3Q256,143.3 247.3,138.3L196.7,109Q188,104 196.7,99Z", "#79238E"],
  ["M399.3,221.7Q408,216.7 416.7,221.7L467.3,251Q476,256 467.3,261L416.7,290.3Q408,295.3 399.3,290.3L348.7,261Q340,256 348.7,251Z", "#1FD082"],
  ["M247.3,373.7Q256,368.7 264.7,373.7L315.3,403Q324,408 315.3,413L264.7,442.3Q256,447.3 247.3,442.3L196.7,413Q188,408 196.7,403Z", "#2F3EEA"],
  ["M95.3,221.7Q104,216.7 112.7,221.7L163.3,251Q172,256 163.3,261L112.7,290.3Q104,295.3 95.3,290.3L44.7,261Q36,256 44.7,251Z", "#FC7634"],
  ["M328.5,130.4Q331,126.1 327.3,129.4L216.4,227.7Q212.7,231 212.9,236L216.8,318.6Q217,323.5 219.5,319.2Z", "#FFFFFF"],
  ["M330,131Q331,126.1 328.5,130.4L219.5,319.2Q217,323.5 221.4,321.3L294.9,283.3Q299.3,281 300.3,276.1Z", "#C3C6EC"],
];

// Simplified variant for 32 px and below: bigger tiles, a stubbier needle, no rounded detail.
const SMALL: [string, string][] = [
  ["M247.3,35.9Q256,30.9 264.7,35.9L339.3,79Q348,84 339.3,89L264.7,132.1Q256,137.1 247.3,132.1L172.7,89Q164,84 172.7,79Z", "#79238E"],
  ["M419.3,207.9Q428,202.9 436.7,207.9L511.3,251Q520,256 511.3,261L436.7,304.1Q428,309.1 419.3,304.1L344.7,261Q336,256 344.7,251Z", "#1FD082"],
  ["M247.3,379.9Q256,374.9 264.7,379.9L339.3,423Q348,428 339.3,433L264.7,476.1Q256,481.1 247.3,476.1L172.7,433Q164,428 172.7,423Z", "#2F3EEA"],
  ["M75.3,207.9Q84,202.9 92.7,207.9L167.3,251Q176,256 167.3,261L92.7,304.1Q84,309.1 75.3,304.1L0.7,261Q-8,256 0.7,251Z", "#FC7634"],
  ["M320,145.1L197.1,222L214,328.7Z", "#FFFFFF"],
  ["M320,145.1L214,328.7L314.9,290Z", "#C3C6EC"],
];

/**
 * The DTU Compass product mark (draft pending brand approval, #26), inline so it costs no request.
 * `tile` (default) draws the navy rounded tile for light backgrounds; set `tile={false}` on navy.
 * `small` switches to the simplified drawing for 32 px and below (header, favicon sizes).
 * Decorative by default; pass `title` when the mark stands alone as a link or image.
 */
export function CompassMark({
  tile = true,
  small = false,
  title,
  className,
}: {
  tile?: boolean;
  small?: boolean;
  title?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 512 512"
      className={cn("size-8 shrink-0", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      {tile && <rect width="512" height="512" rx="115" fill="#030F4F" />}
      <g transform={tile ? (small ? "translate(20.5 20.5) scale(0.92)" : "translate(56.3 56.3) scale(0.78)") : small ? "translate(10.2 10.2) scale(0.96)" : undefined}>
        {(small ? SMALL : FULL).map(([d, fill]) => (
          <path key={d} d={d} fill={fill} />
        ))}
      </g>
    </svg>
  );
}
