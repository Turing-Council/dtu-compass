import { useId } from "react";
import { PART_INK } from "@/components/plan/part-colours";
import { ects } from "@/lib/format";
import { arcPath, type CategoryProgress, type Requirements, ringArcs, ringCategories, ringSummary, say } from "@/lib/programme";

const SIZE = 128;
const STROKE = 16;
const R = (SIZE - STROKE) / 2;
const GAP = 3; // degrees between two parts

type Arc = { key: string; ink: string; start: number; end: number; plannedEnd: number; passedEnd: number };

/**
 * The degree as a donut (PLAN-13, ADR-014): one part after the other from 12 o'clock, each as long as its ECTS. In a part
 * the passed ECTS are solid, the planned ones striped and what is open is its colour at 30 %. Without rules it is one grey
 * ring. `status={false}`: a shared plan that does not say what is passed, so everything planned is solid. Colour is never
 * the only signal (UX-01): the picture has a name with all numbers, and `DegreeParts` beside it says them in words.
 * `bare`: small and without the numbers, beside a text that has them (a row of /plans); a screen reader skips it.
 * `total` null: the length of the degree is not known; the ring then fills against `goal`.
 */
export function ProgrammeRing({
  rules,
  planned,
  passed,
  total,
  goal,
  status = true,
  bare,
  s,
  locale,
  className = "",
}: {
  rules: Requirements | null;
  planned: number;
  passed: number;
  total: number | null;
  goal?: number;
  status?: boolean;
  bare?: boolean;
  s: Record<string, string>;
  locale: string;
  className?: string;
}) {
  const id = useId();
  const cats = rules ? ringCategories(rules) : [{ kind: "programme", required_ects: total ?? goal ?? 0, planned_ects: planned, passed_ects: passed, groups: [] } as CategoryProgress];
  const arcs: Arc[] = ringArcs(cats, rules ? GAP : 0).map((a) => ({ ...a, key: a.kind, ink: rules ? PART_INK[a.kind] : "text-chart-normal", passedEnd: status ? a.passedEnd : a.plannedEnd }));
  const n = (v: number) => ects(v, locale)!;
  return (
    <div className={`relative shrink-0 ${bare ? "size-12 lg:size-14" : "size-22 lg:size-32"} ${className}`}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} {...(bare ? { "aria-hidden": true } : { role: "img", "aria-label": ringSummary(s, { rules, planned, passed, total, status }, locale) })} className="size-full">
        <defs>
          <pattern id={id} width="5.5" height="5.5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="5.5" height="5.5" fill="#fff" />
            <rect width="1.75" height="5.5" fill="#000" />
          </pattern>
          <mask id={`${id}-m`} maskUnits="userSpaceOnUse" x="0" y="0" width={SIZE} height={SIZE}>
            <rect width={SIZE} height={SIZE} fill={`url(#${id})`} />
          </mask>
        </defs>
        {arcs.map((a) => (
          <g key={a.key} className={a.ink} fill="none" stroke="currentColor" strokeWidth={STROKE}>
            <Part a0={a.start} a1={a.end} className={rules ? "opacity-30" : "text-chart-track"} />
            <g mask={`url(#${id}-m)`}>
              <Part a0={a.passedEnd} a1={a.plannedEnd} />
            </g>
            <Part a0={a.start} a1={a.passedEnd} />
          </g>
        ))}
      </svg>
      {!bare && (
        <p aria-hidden className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
          <span className="text-number-sm lg:text-number">{n(planned)}</span>
          {total === null ? (
            <span className="max-w-14 text-center text-tiny text-muted-foreground lg:max-w-16 lg:text-small lg:leading-4">{s.ectsPlanned}</span>
          ) : (
            <>
              <span className="text-tiny text-muted-foreground lg:hidden">{say(s, "of", { n: n(total) })}</span>
              <span className="hidden text-small text-muted-foreground lg:block">{say(s, "ofEcts", { n: n(total) })}</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}

function Part({ a0, a1, className }: { a0: number; a1: number; className?: string }) {
  if (a1 - a0 < 0.01) return null;
  // One arc can't be a whole circle: its two ends would be the same point.
  return a1 - a0 > 359.9 ? <circle cx={SIZE / 2} cy={SIZE / 2} r={R} className={className} /> : <path d={arcPath(SIZE / 2, SIZE / 2, R, a0, a1)} className={className} />;
}
