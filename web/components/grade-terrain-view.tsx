import { type Scene, WIDTH } from "@/lib/terrain";

/**
 * Draws a grade-terrain scene (lib/terrain.ts): SVG polygons for the bars, HTML labels on top so their text keeps its
 * real size at any width. No hooks: the server renders the still with it and the live version re-renders it as it turns.
 * Decorative (`aria-hidden`): the figure's caption and its table carry the facts. No `cn`: it would pull tailwind-merge
 * into the live chunk.
 */
export function TerrainView({ scene, className }: { scene: Scene; className?: string }) {
  return (
    <div aria-hidden className={`relative select-none ${className ?? ""}`}>
      <svg viewBox={`0 0 ${WIDTH} ${scene.h}`} className="block h-auto w-full" style={{ stroke: "var(--terrain-edge)", strokeWidth: 0.75, strokeLinejoin: "round" }}>
        {scene.polys.map((p) => (
          <polygon key={p.key} points={p.points} style={{ fill: p.fill }} />
        ))}
      </svg>
      {scene.labels.map((l) => (
        <span
          key={l.key}
          className={`label-mono absolute -translate-y-1/2 whitespace-nowrap max-sm:text-[0.625rem] ${l.anchor === "middle" ? "-translate-x-1/2" : ""} ${l.front ? "text-foreground" : "text-muted-foreground"}`}
          style={{ left: `${((l.x / WIDTH) * 100).toFixed(2)}%`, top: `${((l.y / scene.h) * 100).toFixed(2)}%` }}
        >
          {l.text}
        </span>
      ))}
    </div>
  );
}
