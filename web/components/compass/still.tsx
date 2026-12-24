import { type CSSProperties } from "react";
import { type Ink, type Mark, METAL, pathData, type Scene } from "@/lib/compass";

const ink = (name: Ink) => `var(--${name})`;

const FINE = 10; // dots are counted in tenths, so that their path needs no decimal points
/**
 * Dots of one size as one path: a line of no length with round ends is a circle, and much shorter than a <circle>. Each
 * starts from the one before, which keeps the page's HTML small.
 */
function dotPaths(at: number[]): [number, string][] {
  const bySize = new Map<number, { d: string; x: number; y: number }>();
  for (let i = 0; i < at.length; i += 3) {
    const r = Math.round(at[i + 2] * 4) / 4;
    const [x, y] = [Math.round(at[i] * FINE), Math.round(at[i + 1] * FINE)];
    const last = bySize.get(r) ?? { d: "", x: 0, y: 0 };
    const down = y - last.y;
    bySize.set(r, { d: `${last.d}m${x - last.x}${down < 0 ? "" : " "}${down}h0`, x, y });
  }
  return [...bySize].map(([r, { d }]) => [r, d]);
}

const matrix = ([a, b, c, d, e, f]: number[], by = 1) =>
  `matrix(${[a / by, b / by, c / by, d / by].map((v) => Math.round(v * 10000) / 10000).join(" ")} ${Math.round(e * 100) / 100} ${Math.round(f * 100) / 100})`;

function MarkView({ mark: m, id }: { mark: Mark; id: string }) {
  if (m.kind === "dots") {
    return (
      <g transform={matrix(m.m, FINE)} stroke={ink(m.fill)} opacity={m.alpha === 1 ? undefined : m.alpha}>
        {dotPaths(m.at).map(([r, d]) => (
          <path key={r} d={d} strokeWidth={r * 2 * FINE} />
        ))}
      </g>
    );
  }
  if (m.kind === "text") {
    return (
      <text transform={matrix(m.m)} dy=".35em" fontSize={Math.round(m.size * 10) / 10} fontWeight={m.weight} fill={ink(m.fill)} opacity={m.alpha}>
        {m.text}
      </text>
    );
  }
  return (
    <>
      {m.metal && (
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={m.metal.x0} x2={m.metal.x1} y1="0" y2="0">
          {METAL[m.metal.side].map((c, i) => (
            <stop key={i} offset={[0, 0.45, 1][i]} stopColor={ink(c)} />
          ))}
        </linearGradient>
      )}
      <path
        d={pathData(m.path)}
        fill={m.metal ? `url(#${id})` : m.fill && ink(m.fill)}
        stroke={m.line && ink(m.line)}
        strokeWidth={m.line && Math.round((m.width ?? 1) * 100) / 100}
        strokeDasharray={m.dash?.join(" ")}
        strokeLinecap={m.line && "butt"}
        opacity={m.alpha === 1 ? undefined : m.alpha}
      />
    </>
  );
}

/** One picture of the compass without canvas or script: the server's version, and the one that stays under less motion. */
export function CompassStill({ scene, id, className, style }: { scene: Scene; id: string; className?: string; style?: CSSProperties }) {
  return (
    <svg aria-hidden viewBox={`0 0 ${scene.w} ${scene.h}`} fill="none" strokeLinecap="round" textAnchor="middle" className={className} style={style}>
      {scene.marks.map((m, i) => (
        <MarkView key={i} mark={m} id={`${id}-${i}`} />
      ))}
    </svg>
  );
}
