// The landing page's grade terrain (ADR-012): one real course's grade distribution per exam term, drawn as 3D bars
// (grade across, term in depth, share of the term's students up). Pure: no framework imports, so node:test can load it,
// and the same code draws the server-rendered still and the live, turnable version (components/grade-terrain*).
import type { components } from "./api/schema";
import { rubberBand } from "../components/motion/math.ts";
import { GRADE_STEPS } from "./grades.ts";

type TermHistory = components["schemas"]["TermHistory"];

/** One exam term: its 7-step graded students and each grade's share of them (12 → -3). */
export type TerrainRow = { term: string; n: number; shares: number[] };

/**
 * The terms a terrain can show, oldest first: published 7-step results from at least `minN` students (the home page
 * passes `thresholds.smallSample`, so no term it draws would need a small-sample marker), no re-exam-only terms, at most `max`. Pass/fail terms have no 7-step counts and drop out.
 */
export function terrainRows(history: readonly TermHistory[], minN: number, max = 8): TerrainRow[] {
  const rows: TerrainRow[] = [];
  for (const h of history) {
    if (h.grade_state !== "ok" || h.reexam_only || !h.grade_counts) continue;
    const counts = GRADE_STEPS.map((g) => h.grade_counts?.[g] ?? 0);
    const n = counts.reduce((s, c) => s + c, 0);
    if (n >= minN && n > 0) rows.push({ term: h.term, n, shares: counts.map((c) => c / n) });
  }
  return rows.slice(-max);
}

/** Camera angles in degrees. Yaw turns the terrain about its vertical axis; pitch looks down on it. */
export type View = { yaw: number; pitch: number };
export const VIEW: View = { yaw: -30, pitch: 26 };
/** How far the live version may be turned (and what the still is sized for). */
export const LIMITS = { yaw: [-46, -14], pitch: [18, 36] } as const;
/** How far past LIMITS a pull may stretch it (rubber band, T4); the viewBox has room for it, so no bar ever clips. */
export const OVERSHOOT = { yaw: 8, pitch: 4 } as const;
type Axis = keyof typeof LIMITS;

/** The angle shown for a pulled angle `v`: itself inside LIMITS, past them it gives way less and less (never OVERSHOOT). */
export function band(v: number, axis: Axis): number {
  const [lo, hi] = LIMITS[axis];
  const edge = Math.min(hi, Math.max(lo, v));
  return edge + rubberBand(v - edge, OVERSHOOT[axis]);
}

/**
 * One frame (`dt` ms) after a drag is let go: the angle `v` coasts on at `vel` (°/ms), which decays (0.94 per 60 Hz frame);
 * past a limit the flick dies fast and the angle springs back to the limit. Returns [angle, velocity]; at rest when the
 * velocity is 0 and the angle is inside LIMITS.
 */
export function coast(v: number, vel: number, dt: number, axis: Axis): [number, number] {
  const [lo, hi] = LIMITS[axis];
  const frames = dt / (1000 / 60);
  let x = v + vel * dt;
  let nv = vel * 0.94 ** frames;
  const edge = Math.min(hi, Math.max(lo, x));
  if (x !== edge) {
    nv *= 0.6 ** frames;
    x = edge + (x - edge) * Math.exp(-dt / 140);
    if (Math.abs(x - edge) < 0.01) x = edge;
  }
  return [x, Math.abs(nv) < 1e-3 ? 0 : nv];
}

/** The SVG viewBox width; its height follows the data (`Scene.h`). */
export const WIDTH = 640;

export type Poly = { key: string; points: string; fill: string };
export type Label = { key: string; x: number; y: number; text: string; anchor: "start" | "middle" | "end"; front: boolean };
export type Scene = { h: number; polys: Poly[]; labels: Label[] };

type V3 = [number, number, number];

const GAP = 1; // column pitch (world units)
const ROW_GAP = 1.3; // row pitch: room for a label per term
const BAR = 0.62; // bar width and depth
const HEIGHT = 3.4; // the tallest share's height
const DIST = 15; // camera distance
const LIGHT: V3 = norm([-0.5, 0.85, -0.45]); // from the upper left, slightly in front

function norm([x, y, z]: V3): V3 {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rad = (d: number) => (d * Math.PI) / 180;

function camera(view: View) {
  const [cy, sy, cp, sp] = [Math.cos(rad(view.yaw)), Math.sin(rad(view.yaw)), Math.cos(rad(view.pitch)), Math.sin(rad(view.pitch))];
  return {
    /** World point → [screen x, screen y] (before fitting) and depth. */
    project([x, y, z]: V3): V3 {
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      const y2 = y * cp + z1 * sp;
      const z2 = -y * sp + z1 * cp;
      const s = DIST / (DIST + z2);
      return [x1 * s, -y2 * s, z2];
    },
    /** The camera's position in world space (the inverse rotation of [0, 0, -DIST]). */
    eye: [-DIST * cp * sy, DIST * sp, -DIST * cp * cy] as V3,
  };
}

/** Grid extents for `rows` terms: columns are grades (x), rows are terms (z, newest in front). */
function layout(rows: number) {
  const x = (c: number) => (c - (GRADE_STEPS.length - 1) / 2) * GAP;
  const z = (r: number) => ((rows - 1) / 2 - r) * ROW_GAP; // r = rows - 1 (newest) is nearest
  return { x, z, halfW: (GRADE_STEPS.length * GAP) / 2, halfD: (rows * ROW_GAP) / 2 };
}

/** Scale and offset that fit the terrain, at every allowed angle (overshoot included), into the viewBox with room for labels. */
function fit(rows: readonly TerrainRow[]) {
  const { halfW, halfD } = layout(rows.length);
  const top = HEIGHT * 1.02;
  const corners: V3[] = [];
  for (const x of [-halfW, halfW]) for (const y of [0, top]) for (const z of [-halfD, halfD]) corners.push([x, y, z]);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const yaw of [LIMITS.yaw[0] - OVERSHOOT.yaw, VIEW.yaw, LIMITS.yaw[1] + OVERSHOOT.yaw]) {
    for (const pitch of [LIMITS.pitch[0] - OVERSHOOT.pitch, VIEW.pitch, LIMITS.pitch[1] + OVERSHOOT.pitch]) {
      const cam = camera({ yaw, pitch });
      for (const p of corners) {
        const [sx, sy] = cam.project(p);
        [x0, y0, x1, y1] = [Math.min(x0, sx), Math.min(y0, sy), Math.max(x1, sx), Math.max(y1, sy)];
      }
    }
  }
  // Margins: term labels on the right, grade labels below.
  const pad = { l: 12, r: 120, t: 8, b: 30 };
  const s = (WIDTH - pad.l - pad.r) / (x1 - x0);
  return { s, ox: pad.l - x0 * s, oy: pad.t - y0 * s, h: Math.round(pad.t + pad.b + (y1 - y0) * s) };
}

/** A face's fill: lit or shaded on the bar's ramp, faded towards the canvas for older terms (depth cue, not data). */
function fill(light: number, fail: boolean, fade: number): string {
  const ramp = fail ? "--terrain-fail" : "--terrain";
  const lit = Math.round(light * 100);
  const face = `color-mix(in oklab, var(${ramp}-lit) ${lit}%, var(${ramp}-shade))`;
  return fade ? `color-mix(in oklab, ${face}, var(--background) ${fade}%)` : face;
}

/**
 * The terrain as SVG polygons (painted back to front) and labels, for `view`. `termLabels[i]` labels `rows[i]`;
 * `gradeLabels` the columns. Heights are shares of each term's own students, on one scale (the tallest share overall).
 */
export function scene(rows: readonly TerrainRow[], view: View, termLabels: readonly string[], gradeLabels: readonly string[] = GRADE_STEPS): Scene {
  const cam = camera(view);
  const { x, z, halfW, halfD } = layout(rows.length);
  const { s, ox, oy, h: height } = fit(rows);
  const max = Math.max(...rows.flatMap((r) => r.shares), 1e-9);
  const pt = (p: V3) => {
    const [sx, sy] = cam.project(p);
    return [ox + sx * s, oy + sy * s] as const;
  };
  const pts = (ps: V3[]) => ps.map((p) => pt(p).map((v) => v.toFixed(1)).join(",")).join(" ");

  const polys: Poly[] = [];
  // The floor: a plate under the bars with one line per row.
  polys.push({ key: "floor", points: pts([[-halfW, 0, -halfD], [halfW, 0, -halfD], [halfW, 0, halfD], [-halfW, 0, halfD]]), fill: "var(--terrain-floor)" });

  type Box = { depth: number; faces: Poly[] };
  const boxes: Box[] = [];
  const h = BAR / 2;
  rows.forEach((row, r) => {
    const fade = rows.length > 1 ? Math.round(((rows.length - 1 - r) / (rows.length - 1)) * 62) : 0;
    row.shares.forEach((share, c) => {
      if (share <= 0) return;
      const [cx, cz, y] = [x(c), z(r), Math.max((share / max) * HEIGHT, 0.04)];
      const fail = GRADE_STEPS[c] === "00" || GRADE_STEPS[c] === "-3";
      const [a, b, f, k] = [cx - h, cx + h, cz - h, cz + h]; // left, right, front, back
      const faces: [string, V3, V3[]][] = [
        ["top", [0, 1, 0], [[a, y, f], [b, y, f], [b, y, k], [a, y, k]]],
        ["front", [0, 0, -1], [[a, 0, f], [b, 0, f], [b, y, f], [a, y, f]]],
        ["back", [0, 0, 1], [[a, 0, k], [b, 0, k], [b, y, k], [a, y, k]]],
        ["left", [-1, 0, 0], [[a, 0, f], [a, 0, k], [a, y, k], [a, y, f]]],
        ["right", [1, 0, 0], [[b, 0, f], [b, 0, k], [b, y, k], [b, y, f]]],
      ];
      boxes.push({
        depth: cam.project([cx, y / 2, cz])[2],
        faces: faces
          .filter(([, n, ps]) => dot(n, [cam.eye[0] - ps[0][0], cam.eye[1] - ps[0][1], cam.eye[2] - ps[0][2]]) > 0)
          .map(([name, n, ps]) => ({ key: `${r}-${c}-${name}`, points: pts(ps), fill: fill(0.2 + 0.8 * Math.max(0, dot(n, LIGHT)), fail, fade) })),
      });
    });
  });
  boxes.sort((p, q) => q.depth - p.depth); // far first
  for (const b of boxes) polys.push(...b.faces);

  const labels: Label[] = [];
  // Grade labels under the newest (front) row; term labels past the right end of each row.
  gradeLabels.forEach((g, c) => {
    const [lx, ly] = pt([x(c), 0, -halfD - 0.25]);
    labels.push({ key: `g${c}`, x: lx, y: ly + 14, text: g, anchor: "middle", front: true });
  });
  rows.forEach((_, r) => {
    const [lx, ly] = pt([halfW + 0.2, 0, z(r)]);
    labels.push({ key: `t${r}`, x: lx + 6, y: ly + 4, text: termLabels[r] ?? "", anchor: "start", front: r === rows.length - 1 });
  });
  return { h: height, polys, labels };
}
