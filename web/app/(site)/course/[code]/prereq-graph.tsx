import Link from "next/link";
import type { CSSProperties } from "react";
import { LinkPending } from "@/components/link-pending";
import type { Course } from "@/lib/api/client";
import type { I18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** One box in a column: a single course, or an "one of" group of courses. Recommended ones get a dashed edge. */
type Box = { codes: string[]; dashed: boolean };

// Fixed sizes (px) so the server can place the arcs without measuring: a node is NODE tall, nodes in a group
// sit GAP apart inside PAD padding and a 1px border, and boxes in a column sit COL apart.
const NODE = 44;
const GAP = 8;
const PAD = 6;
const COL = 20;
const boxH = (b: Box) => Math.max(1, b.codes.length) * NODE + Math.max(0, b.codes.length - 1) * GAP + (b.codes.length > 1 ? 2 * PAD + 2 : 0);
const colH = (boxes: Box[]) => (boxes.length ? boxes.reduce((s, b) => s + boxH(b), 0) + (boxes.length - 1) * COL : NODE);

/**
 * T6 stage the focus: hovering (fine pointers) or focusing a node brings its box and its arc forward and steps the
 * others back. Plain CSS keyed on data attributes (`l0`, `r2`: side and box index), so the graph stays server-rendered.
 * Dimmed boxes stay at 0.75 so muted text (the "one of" legend, the plan island's IN PLAN/PASSED marks) keeps ≥ 5.3:1 light, 6.4:1 dark; the arcs carry no text.
 */
function stageCss(left: number, right: number) {
  const ids = [...Array.from({ length: left }, (_, i) => `l${i}`), ...Array.from({ length: right }, (_, i) => `r${i}`)];
  if (ids.length === 0) return "";
  const any = `:is(${ids.map((id) => `[data-pg=${id}]`).join(",")})`;
  // :has() can't nest, so hover and keyboard focus are separate selectors: `X:hover` and `X :focus-visible`.
  const rules = (on: (sel: string) => string) =>
    `.prereq-graph:has(${on(any)}) [data-pg]{opacity:.75}.prereq-graph:has(${on(any)}) [data-pg-e]{opacity:.35}` +
    ids
      .map((id) => {
        const has = `.prereq-graph:has(${on(`[data-pg=${id}]`)})`;
        return `${has} :is([data-pg=${id}],[data-pg-e=${id}]){opacity:1}${has} [data-pg-e=${id}]{stroke:var(--foreground);stroke-width:2px}`;
      })
      .join("");
  return (
    `.prereq-graph [data-pg],.prereq-graph [data-pg-e]{transition:opacity 150ms var(--ease-out),stroke 150ms var(--ease-out)}` +
    `@media (hover:hover) and (pointer:fine){${rules((sel) => `${sel}:hover`)}}` +
    rules((sel) => `${sel} :focus-visible`)
  );
}

/** The vertical centre of each box when the column is centred in a box H tall. */
function centres(boxes: Box[], H: number) {
  let y = (H - colH(boxes)) / 2;
  return boxes.map((b) => {
    const mid = y + boxH(b) / 2;
    y += boxH(b) + COL;
    return mid;
  });
}

/**
 * "Before you start" as a graph: the courses it needs → this course → the courses that need it. Wide screens draw
 * arcs (server-rendered SVG, positions computed from the fixed node sizes); phones stack the three columns.
 * Only courses are nodes; DTU's free-text hints are the caller's, under the graph.
 */
export function PrereqGraph({ c, titles, fade, i18n, title }: { c: Course; titles: Map<string, string> | null; fade?: boolean; i18n: I18n; title: string }) {
  const c18 = i18n.t.course;
  const left: Box[] = (c.prerequisites ?? []).map((g) => ({ codes: g.any_of, dashed: g.kind === "recommended" }));
  const right: Box[] = (c.unlocks ?? []).map((u) => ({ codes: [u.code], dashed: u.kind === "recommended" }));
  const H = Math.max(colH(left), colH(right));
  const dashed = [...left, ...right].some((b) => b.dashed);
  const css = stageCss(left.length, right.length);
  return (
    <figure className="prereq-graph">
      {css && <style>{css}</style>}
      <div style={{ "--h": `${H}px` } as CSSProperties} className="grid grid-cols-[minmax(0,1fr)] items-end md:grid-cols-[minmax(0,1fr)_4rem_minmax(0,19rem)_4rem_minmax(0,1fr)]">
        <div>
          <h3 className="label-mono mb-3 text-muted-foreground">{c18.prior}</h3>
          <Column side="l" boxes={left} titles={titles} fade={fade} i18n={i18n} empty={c18.noPrereq} />
        </div>
        <Edges side="l" boxes={left} H={H} into />
        <div className="flex flex-col md:h-(--h) md:justify-center">
          <span aria-hidden className="mx-auto block h-6 w-px bg-border-strong md:hidden" />
          <p style={{ height: NODE }} className="flex min-w-0 items-center gap-2 rounded-md bg-inverse px-3 text-inverse-foreground">
            <span className="label-mono shrink-0">{c.code}</span>
            <span className="min-w-0 truncate text-caption">{title}</span>
          </p>
          {right.length > 0 && <span aria-hidden className="mx-auto block h-6 w-px bg-border-strong md:hidden" />}
        </div>
        {right.length > 0 && <Edges side="r" boxes={right} H={H} />}
        {right.length > 0 && (
          <div>
            <h3 className="label-mono mb-3 text-muted-foreground">{c18.leadsTo}</h3>
            <Column side="r" boxes={right} titles={titles} fade={fade} i18n={i18n} />
          </div>
        )}
      </div>
      {dashed && (
        <figcaption className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-caption font-normal text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <Line /> {c18.graphRequired}
          </span>
          <span className="inline-flex items-center gap-2">
            <Line dashed /> {c18.graphRecommended}
          </span>
        </figcaption>
      )}
    </figure>
  );
}

function Line({ dashed }: { dashed?: boolean }) {
  return (
    <svg aria-hidden width="24" height="2" className="stroke-muted-foreground">
      <line x1="0" y1="1" x2="24" y2="1" strokeWidth="2" strokeDasharray={dashed ? "4 3" : undefined} />
    </svg>
  );
}

function Column({ side, boxes, titles, fade, i18n, empty }: { side: "l" | "r"; boxes: Box[]; titles: Map<string, string> | null; fade?: boolean; i18n: I18n; empty?: string }) {
  if (boxes.length === 0)
    return (
      <p style={{ height: NODE }} className="flex items-center rounded-md border border-dashed border-border-strong px-3 text-caption text-muted-foreground md:my-[calc((var(--h)-44px)/2)]">
        {empty}
      </p>
    );
  return (
    <ul className="flex flex-col md:h-(--h) md:justify-center" style={{ gap: COL }}>
      {boxes.map((b, i) =>
        b.codes.length === 1 ? (
          <li key={i} data-pg={`${side}${i}`}>
            <Node code={b.codes[0]} titles={titles} fade={fade} i18n={i18n} />
          </li>
        ) : (
          // T23: nodes inside a group are 16 − 6 = 10 px round (concentric with the group's 16 px over its 6 px padding).
          <li key={i} data-pg={`${side}${i}`} style={{ height: boxH(b), padding: PAD, gap: GAP }} className={cn("relative flex flex-col rounded-lg border border-border-strong", b.dashed && "border-dashed")}>
            <span className="label-mono absolute -top-2 left-2 bg-background px-1 leading-none text-muted-foreground">{i18n.t.course.oneOf.replace(/:$/, "")}</span>
            {b.codes.map((code) => (
              <Node key={code} code={code} titles={titles} fade={fade} i18n={i18n} grouped />
            ))}
          </li>
        ),
      )}
    </ul>
  );
}

function Edges({ side, boxes, H, into }: { side: "l" | "r"; boxes: Box[]; H: number; into?: boolean }) {
  const mid = H / 2;
  return (
    <svg aria-hidden viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" className="hidden h-(--h) w-full md:block">
      {centres(boxes, H).map((y, i) => (
        <path
          key={i}
          data-pg-e={`${side}${i}`}
          d={into ? `M0 ${y} C60 ${y} 40 ${mid} 100 ${mid}` : `M0 ${mid} C60 ${mid} 40 ${y} 100 ${y}`}
          fill="none"
          vectorEffect="non-scaling-stroke"
          strokeWidth="1.5"
          strokeDasharray={boxes[i].dashed ? "5 4" : undefined}
          className="stroke-muted-foreground/60"
        />
      ))}
    </svg>
  );
}

/** A course node: code and title on one line. `data-plan-chip` lets the plan island mark it "in plan"/"passed". */
function Node({ code, titles, fade, grouped, i18n }: { code: string; titles: Map<string, string> | null; fade?: boolean; grouped?: boolean; i18n: I18n }) {
  const t = titles?.get(code);
  return (
    <Link
      href={i18n.href(`/course/${code}`)}
      title={t ? `${code} ${t}` : code}
      data-plan-chip={code}
      style={{ height: NODE }}
      className={cn(
        "tactile-card relative flex min-w-0 items-center gap-2 border bg-glass px-3 text-caption after:ml-auto after:shrink-0 after:text-muted-foreground hover:border-border-hover hover:bg-glass-hover",
        grouped ? "rounded-sm" : "rounded-md",
      )}
    >
      <span className="label-mono shrink-0">{code}</span>
      {/* T15: streamed titles fade in over their placeholder bars. */}
      {t && <span className={cn("min-w-0 truncate font-normal", fade && "handoff")}>{t}</span>}
      {!titles && <span aria-hidden className="skeleton h-3 w-24" />}
      <LinkPending className="inset-x-3 bottom-0" />
    </Link>
  );
}
