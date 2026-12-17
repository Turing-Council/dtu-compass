import { useId } from "react";
import type { RevealState } from "@/components/motion/use-in-view-once";
import { ects } from "@/lib/format";
import { arcPath, categoryName, type CategoryKind, type Requirements, ringArcs, ringCategories, ringSummary, say } from "@/lib/programme";

const SIZE = 200;
const R = 78;
const STROKE = 24;
const GAP = 2.5; // degrees between segments: about 3.4 px at the arc's middle

/**
 * DTU's MSc structure as a donut (PLAN-13, ADR-014; hand-rolled SVG like the grade chart, PERF-03).
 * Segments are sized by required ECTS in DTU's order. In each: passed ECTS solid, planned-but-not-passed hatched in the
 * same hue's tint, the rest track. The category colours are the one exception to DESIGN.md's accent rules and live here
 * and in the requirements panel's dots only (`--cat-*` tokens). Colour is never the only signal (UX-01, WCAG 1.4.11):
 * the legend gives every segment's name and `planned / required`, the tint is hatched, and a table repeats it for
 * screen readers. `wipe` (from useInViewOnce, in a client parent): "pending" hides the arcs, "in" wipes them in clockwise
 * from 12 o'clock once (a stroke-dashoffset transition on an SVG mask: CSS only, so this stays a server-safe component).
 * Without it, or "idle" (reduced motion, on screen at mount, seen before), the ring is static.
 *
 * <ProgrammeRing req={requirements} s={t.plan.client} locale="en" />
 */
export function ProgrammeRing({ req, s, locale, className, wipe }: { req: Requirements; s: Record<string, string>; locale: string; className?: string; wipe?: RevealState }) {
  const id = useId();
  const cats = ringCategories(req);
  const arcs = ringArcs(cats, GAP);
  const planned = cats.reduce((a, c) => a + c.planned_ects, 0);
  const passed = cats.reduce((a, c) => a + c.passed_ects, 0);
  const v = (kind: CategoryKind, tint = false) => `var(--cat-${kind}${tint ? "-tint" : ""})`;
  const arc = (a0: number, a1: number, stroke: string, key: string) =>
    a1 - a0 > 0.01 && <path key={key} d={arcPath(SIZE / 2, SIZE / 2, R, a0, a1)} fill="none" stroke={stroke} strokeWidth={STROKE} />;

  return (
    <div className={`flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8 ${className ?? ""}`}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={ringSummary(s, req, locale)} className="size-48 shrink-0 sm:size-56">
        <defs>
          {cats.map((c) => (
            // The planned tint: its colour with diagonal stripes of the solid colour.
            <pattern key={c.kind} id={`${id}-${c.kind}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="7" height="7" fill={v(c.kind, true)} />
              <rect width="2.5" height="7" fill={v(c.kind)} />
            </pattern>
          ))}
          {wipe && (
            <mask id={`${id}-wipe`} maskUnits="userSpaceOnUse" x="0" y="0" width={SIZE} height={SIZE}>
              <circle
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={R}
                fill="none"
                stroke="#fff"
                strokeWidth={STROKE + 4}
                pathLength={1}
                strokeDasharray="1.02 1"
                transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
                className={wipe === "in" ? "transition-[stroke-dashoffset] duration-400 ease-out" : ""}
                style={{ strokeDashoffset: wipe === "pending" ? 1.02 : 0 }}
              />
            </mask>
          )}
        </defs>
        <g mask={wipe ? `url(#${id}-wipe)` : undefined}>
          {arcs.map((a) => [
            arc(a.start, a.end, "var(--chart-track)", `${a.kind}-track`),
            arc(a.start, a.plannedEnd, `url(#${id}-${a.kind})`, `${a.kind}-planned`),
            arc(a.start, a.passedEnd, v(a.kind), `${a.kind}-passed`),
          ])}
        </g>
        <text x={SIZE / 2} y={SIZE / 2 - 2} textAnchor="middle" className="fill-foreground font-mono text-[18px] font-medium tabular-nums">
          {ects(planned, locale)} / {ects(req.total_ects, locale)}
        </text>
        <text x={SIZE / 2} y={SIZE / 2 + 16} textAnchor="middle" className="fill-muted-foreground font-mono text-[11px] uppercase tracking-widest">
          {s.prog_centre}
        </text>
        <text x={SIZE / 2} y={SIZE / 2 + 34} textAnchor="middle" className="fill-muted-foreground text-[11px]">
          {say(s, "prog_passedOf", { passed: ects(passed, locale) })}
        </text>
      </svg>
      {/* The visible legend and the table say the same; screen readers get the table. */}
      <ul aria-hidden className="grid w-full min-w-0 gap-3">
        {cats.map((c) => (
          <li key={c.kind} className="flex items-start gap-3">
            <span className="mt-1.5 size-3 shrink-0 rounded-full" style={{ background: v(c.kind) }} />
            <span className="min-w-0">
              <span className="block text-caption">{categoryName(s, c)}</span>
              <span className="block font-mono text-label tabular-nums text-muted-foreground">
                {say(s, "prog_legend", { planned: ects(c.planned_ects, locale), required: ects(c.required_ects, locale) })}
              </span>
              <span className="block font-mono text-label tabular-nums text-muted-foreground">{say(s, "prog_passedOf", { passed: ects(c.passed_ects, locale) })}</span>
            </span>
          </li>
        ))}
        <li className="text-caption text-muted-foreground">{s.prog_key}</li>
      </ul>
      <div className="sr-only">
        <table>
          <caption>{s.prog_ringTitle}</caption>
          <thead>
            <tr>
              <th scope="col">{s.prog_colCategory}</th>
              <th scope="col">{s.prog_colPlanned}</th>
              <th scope="col">{s.prog_colPassed}</th>
              <th scope="col">{s.prog_colRequired}</th>
            </tr>
          </thead>
          <tbody>
            {cats.map((c) => (
              <tr key={c.kind}>
                <th scope="row">{categoryName(s, c)}</th>
                <td>{ects(c.planned_ects, locale)}</td>
                <td>{ects(c.passed_ects, locale)}</td>
                <td>{ects(c.required_ects, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
