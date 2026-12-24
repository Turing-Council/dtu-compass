// The home page's big compass (ADR-012): a tilted dial held by two hinges, with one dot per current course that has a
// workload. Direction = department, distance from the middle = workload. Pure: no framework imports, no clock, no random,
// so node:test can load it, and the same scene draws the server's still (SVG) and the live version (canvas).
//
// Units: 1 is the radius the card is measured by (`Frame.r` px). The parts share one centre: the outer ring turns on the
// two hinges, the inner ring turns inside the outer one, the card turns inside the inner one, and a camera at `CAMERA`
// makes the far side smaller.

import { level } from "./levels.ts";

/** An entry of get_dataset_info's `workloads`, as far as the picture needs it. */
export type CompassCourse = {
  code: string;
  department_code: string | null;
  /** As shown: one decimal. */
  workload: number | null;
  /** Evaluation answers: more of them make a bigger dot. */
  votes: number;
};
/** `name` is the short name on the ring (null: the number only); `count` all its courses (default: those with a dot). */
export type CompassDepartment = { code: string; name: string | null; count?: number };
/** The workload entry of get_dataset_info's `metric_limits`. */
export type WorkloadLimits = { low_max: number; high_min: number; decimals: number; min_sample: number };
export type Load = "low" | "normal" | "high";
/** `none`: too few answers for a number; `small`: a number, but no word light or heavy (CRS-02). */
export type Answers = "none" | "small" | "enough";

// ---------------------------------------------------------------- what the browser gets

const SIGNS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const FEW = 50;
const NONE = 59;
/**
 * The courses as one short string, so 1,400 of them stay small on the wire: per department (and first two characters of
 * the code) five signs a course: the rest of the code, the workload in tenths, and the square root of the answers, which is
 * all the size of a dot needs (from FEW on: too few answers for the words light and heavy; from NONE on: fewer than
 * `minAnswers`, too few for a number). The server draws its still from the unpacked string too, so both versions are the same.
 */
export function packCourses(courses: readonly CompassCourse[], limits: WorkloadLimits, minAnswers: number): string {
  const groups = new Map<string, string>();
  for (const c of [...courses].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))) {
    if (c.workload == null || !c.department_code || c.code.length !== 5) continue;
    const key = `${c.department_code}:${c.code.slice(0, 2)}:`;
    const workload = SIGNS[Math.round(Math.min(5, Math.max(0, c.workload)) * 10)];
    const [from, to] = c.votes < minAnswers ? [NONE, SIGNS.length] : c.votes < limits.min_sample ? [FEW, NONE] : [0, FEW];
    const size = Math.min(to - 1, from + Math.round(Math.sqrt(c.votes)));
    groups.set(key, (groups.get(key) ?? "") + c.code.slice(2) + workload + SIGNS[size]);
  }
  return [...groups].map(([k, v]) => k + v).join(";");
}

/** `size`: the square root of the number of answers. */
export type PackedCourse = { code: string; department_code: string; workload: number; answers: Answers; size: number };

export function unpackCourses(pack: string): PackedCourse[] {
  const out: PackedCourse[] = [];
  for (const group of pack ? pack.split(";") : []) {
    const [department_code, head, body] = group.split(":");
    for (let i = 0; i + 5 <= body.length; i += 5) {
      const n = SIGNS.indexOf(body[i + 4]);
      out.push({
        code: head + body.slice(i, i + 3),
        department_code,
        workload: SIGNS.indexOf(body[i + 3]) / 10,
        answers: n < FEW ? "enough" : n < NONE ? "small" : "none",
        size: n - (n < FEW ? 0 : n < NONE ? FEW : NONE),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- layout: which course sits where on the card

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/** `az` and `r`: where on the card (radians, 1 = card radius); `size` its radius there. `load` colours it; without enough `answers` nothing calls the course light or heavy
 * in words (CRS-02), and its dot is small. */
export type Dot = { code: string; az: number; r: number; workload: number; load: Load; answers: Answers; size: number; sector: number };
/** A department's part of the card, in radians clockwise from the top. */
export type Sector = { code: string; name: string | null; from: number; to: number; count: number };
export type Layout = { sectors: Sector[]; dots: Dot[]; index: Map<string, number> };

/** Light, normal or heavy by the one rule in lib/levels.ts. A dot with few answers has the colour too; it is small instead. */
export const loadOf = (workload: number, limits: WorkloadLimits): Load => level([{ ...limits, metric: "workload" }], "workload", workload, limits.min_sample) as Load;

/** How far a workload is from the middle; the few above 4.7 stay clear of the department numbers. */
export const reach = (workload: number) => Math.max(0.06, 0.2397 + (Math.min(4.7, workload) - 2.5) * 0.2798);

/** A number from 0 to 1 that depends only on the text (FNV-1a): the scatter of a dot. */
export function scatter(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const SECTOR_MIN = 1.3 * DEG; // every department gets this much, the rest is shared by number of courses
const START = -12.2 * DEG; // where the first sector starts, so that the big ones sit clear of the ring's bearings

export function compassLayout(courses: readonly PackedCourse[], departments: readonly CompassDepartment[], limits: WorkloadLimits): Layout {
  const byDept = new Map<string, PackedCourse[]>();
  for (const c of courses) {
    if (!byDept.has(c.department_code)) byDept.set(c.department_code, []);
    byDept.get(c.department_code)!.push(c);
  }
  const known = new Map(departments.map((d) => [d.code, d]));
  const order = (code: string) => (/^\d/.test(code) ? code : ` ${code}`); // "KU" stands before 01
  const codes = [...byDept.keys()].sort((a, b) => (order(a) < order(b) ? -1 : 1));
  const counts = codes.map((c) => Math.max(known.get(c)?.count ?? 0, byDept.get(c)!.length));
  const total = counts.reduce((s, n) => s + n, 0) || 1;
  const share = (TAU - SECTOR_MIN * codes.length) / total;

  const sectors: Sector[] = [];
  const dots: Dot[] = [];
  let at = START;
  codes.forEach((code, s) => {
    const width = SECTOR_MIN + counts[s] * share;
    sectors.push({ code, name: known.get(code)?.name ?? null, from: at, to: at + width, count: counts[s] });
    const list = byDept.get(code)!.sort((a, b) => (a.code < b.code ? -1 : 1));
    list.forEach((c, i) => {
      // In order of the course code across the sector, each moved a little by its own code.
      const place = (i + 0.5 + (scatter(c.code) - 0.5) * 1.6) / list.length;
      dots.push({
        code: c.code,
        az: at + SECTOR_MIN / 2 + Math.min(1, Math.max(0, place)) * (width - SECTOR_MIN),
        // The workload has one decimal, so without a scatter within that decimal the dots would stand in circles.
        r: reach(c.workload + (scatter(`${c.code}r`) - 0.5) * 0.09),
        workload: c.workload,
        load: loadOf(c.workload, limits),
        answers: c.answers,
        size: Math.min(0.0168, 0.0048 + 0.000367 * c.size),
        sector: s,
      });
    });
    at += width;
  });
  return { sectors, dots, index: new Map(dots.map((d, i) => [d.code, i])) };
}

// ---------------------------------------------------------------- the camera and the parts

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const mix3 = (a: V3, p: number, b: V3, q: number): V3 => [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];

/** Tilt of each ring in degrees: `outer` on the hinges, `inner` inside the outer ring, `card` inside the inner ring. */
export type Tilt = { outer: number; inner: number; card: number };
/** The whole thing tipped towards a pointer, in degrees. */
export type Tip = { x: number; y: number };

const CAMERA = 5.667; // distance from the centre
const OUTER = { in: 1.22, out: 1.3, h: 0.04 };
const INNER = { in: 1.0735, out: 1.1735, h: 0.0367 };
const CARD = { out: 1.0135, band: 0.884, h: 0.02 };
const HINGE = 1.374;
const PIN = 0.097; // how high the chosen course stands above the card
const RESULT = 0.0645; // and a result
const NEEDLE = { height: 0.118, gap: 0.0287, tail: 0.24, half: 0.0294, pivot: 0.0233 };
const NAMES = 1.1235;

export type Device = "desktop" | "phone";
/** The drawing area and where the dial sits in it. The phone's is larger than the screen and cut at the top. */
export type Frame = { w: number; h: number; cx: number; cy: number; r: number };
export const FRAMES: Record<Device, Frame> = {
  desktop: { w: 660, h: 612, cx: 319.5, cy: 289, r: 236.5 },
  phone: { w: 390, h: 326, cx: 195, cy: 59, r: 192.5 },
};

const LOOK = {
  desktop: {
    hinge: unit([0.9866, -0.1044, 0.1253]),
    rest: { outer: 24.8, inner: -13, card: 2.2 },
    // Degrees between the short and the long marks of the outer ring.
    marks: [1, 5],
    dot: 1, result: 0.0188,
    number: 0.05, name: 0.0505,
  },
  phone: {
    hinge: unit([0.9866, -0.1248, 0.1047]),
    rest: { outer: 19.3, inner: -10, card: -0.9 },
    marks: [2, 10],
    dot: 1.25, result: 0.0233,
    number: 0.068, name: 0,
  },
} as const;
const RINGS = [2.5, 3, 3.5, 4, 4.5];
/** "As expected": the dashed ring. */
export const EXPECTED = 3;
/** On a phone the card is turned so that the chosen department lies here: down and a little to the right, by the results. */
const PHONE_AIM = 144.5 * DEG;

export const restTilt = (device: Device): Tilt => LOOK[device].rest;

/** How far the page has scrolled, 0 to 0.51: a computer's rings stop moving after 380 px, a phone's after 156. */
export const scrollShare = (px: number, device: Device) => Math.min(0.51, Math.max(0, px) / (device === "phone" ? 306 : 744));
/**
 * The rings while the page scrolls (`s` from scrollShare). The rings tip apart, the outer one lies flatter, the card keeps
 * facing the reader.
 */
export function scrollTilt(s: number, device: Device): Tilt {
  const r = LOOK[device].rest;
  const ease = 1 - Math.exp(-2.2 * s);
  const [outer, inner, card] = device === "phone" ? [59, 1.5, 48] : [76, 1, 60];
  return { outer: r.outer + outer * ease, inner: r.inner - (31 + 15 * s) * s * inner, card: r.card - card * ease };
}
/** On a computer the dial also gets a little smaller while the page scrolls. */
export const scrollScale = (s: number, device: Device) => (device === "phone" ? 1 : 1 - 0.2 * s);
/** How far the dial stays behind the page, in px per px scrolled, so that it is in sight while its rings open. */
export const SCROLL_STAY: Record<Device, number> = { desktop: 0.71, phone: 0.22 };

/** How the dial leans towards a pointer at (x, y) of the frame, to add to its tilt. `amount` 0 to 1. */
export function lean(x: number, y: number, frame: Frame, amount = 1): { tilt: Tilt; tip: Tip } {
  // Most of the way close to the middle, then hardly more: the dial never swings.
  const soft = (v: number) => (3 * v) / Math.hypot(1, 3 * v);
  const across = soft((x - frame.cx) / frame.r) * amount;
  const up = soft((frame.cy - y) / frame.r) * amount;
  const back = up > 0 ? up : up * 0.55;
  return { tilt: { outer: 19 * back, inner: 2.5 * back, card: -12.5 * back }, tip: { x: 0, y: 9 * across } };
}

type Plane = { n: V3; x: V3; y: V3 };
type Rig = { outer: Plane; inner: Plane; card: Plane; hinge: V3 };

function rig(device: Device, tilt: Tilt, tip: Tip): Rig {
  const turn = ([x, y, z]: V3): V3 => {
    const [cx, sx, cy, sy] = [Math.cos(tip.x * DEG), Math.sin(tip.x * DEG), Math.cos(tip.y * DEG), Math.sin(tip.y * DEG)];
    const [y1, z1] = [y * cx + z * sx, z * cx - y * sx]; // the far side goes back
    return [x * cy + z1 * sy, y1, z1 * cy - x * sy];
  };
  const u = LOOK[device].hinge;
  const facing = unit(mix3([0, 0, 1], 1, u, -u[2]));
  const up = cross(facing, u);
  const [a, b, c] = [tilt.outer * DEG, tilt.inner * DEG, tilt.card * DEG];
  const no = mix3(facing, Math.cos(a), up, Math.sin(a));
  const v = cross(no, u); // the axis between the outer and the inner ring
  const ni = mix3(no, Math.cos(b), u, Math.sin(b));
  const w = cross(v, ni); // the axis between the inner ring and the card
  const nc = mix3(ni, Math.cos(c), v, Math.sin(c));
  const plane = (n: V3, x: V3, y: V3): Plane => ({ n: turn(n), x: turn(x), y: turn(y) });
  return { outer: plane(no, u, v), inner: plane(ni, w, v), card: plane(nc, w, cross(nc, w)), hinge: turn(u) };
}

// ---------------------------------------------------------------- the scene

/** A path as numbers: 0 x y = move, 1 x y = line, 2 x1 y1 x2 y2 x y = curve, 3 = close. */
export type Path = number[];
/** Names of the CSS variables the colours come from. */
export type Ink =
  | "background" | "card" | "muted" | "foreground" | "muted-foreground" | "border" | "border-strong" | "input"
  | "inverse" | "inverse-foreground" | "scrim" | "primary" | "bad" | "chart-normal" | "good";
/** Metal: a gradient from x0 to x1, light to dark (`front`) or dark to light (`back`). */
export type Metal = { side: "front" | "back"; x0: number; x1: number };
/** The three colours of a metal gradient, at 0, 45 and 100 %. */
export const METAL: Record<Metal["side"], [Ink, Ink, Ink]> = {
  front: ["muted", "border-strong", "input"],
  back: ["input", "border-strong", "border"],
};
export type Mark =
  | { kind: "path"; path: Path; fill?: Ink; metal?: Metal; line?: Ink; width?: number; alpha?: number; dash?: [number, number] }
  /** Dots that lie on the card: x, y, radius in the flat space of `m`, which turns circles into the card's ellipses. */
  | { kind: "dots"; m: Matrix; at: number[]; fill: Ink; alpha: number }
  | { kind: "text"; m: Matrix; text: string; size: number; weight: 400 | 600; fill: Ink; alpha?: number };
export type Matrix = [number, number, number, number, number, number];
export type Scene = { w: number; h: number; marks: Mark[] };

export type Highlight = { codes: readonly string[]; amount: number };
export type View = {
  device: Device;
  tilt?: Tilt;
  tip?: Tip;
  scale?: number;
  /** Moves the dial, px of the frame. */
  shift?: { x: number; y: number };
  /** Card turned by this (radians): phones only, see `phoneTurn`. */
  turn?: number;
  /** Where the needle points: angle on the card (radians) and how far its tip reaches. */
  needle: { az: number; reach: number };
  /** The course that stands out with a ring around it. */
  best: readonly { code: string; amount: number }[];
  /** Search results: bigger, on a pin. Several sets while one changes into the next. */
  results?: readonly Highlight[];
  /** 0: every dot in full colour; 1: all but the results pale. */
  pale?: number;
  /** Black sectors: more than one only while the needle moves. */
  bands?: readonly { sector: number; amount: number }[];
  /** The place under the pointer (flat card position, 1 = card radius): dots near it stand up. */
  near?: { x: number; y: number; amount: number };
};

/** The turn of a phone's card that puts the department of a course at the bottom, where the results are. */
export const phoneTurn = (layout: Layout, code: string | null): number => {
  const d = code === null ? undefined : layout.dots[layout.index.get(code) ?? -1];
  const s = d && layout.sectors[d.sector];
  return PHONE_AIM - (s ? (s.from + s.to) / 2 : START + Math.PI);
};

/** The needle for a course: over its dot, a little short of it. */
export function needleTo(layout: Layout, code: string): { az: number; reach: number } | null {
  const d = layout.dots[layout.index.get(code) ?? -1];
  return d ? { az: d.az, reach: d.r - NEEDLE.gap } : null;
}

/** The view at rest or with results, with nothing moving: what the still shows. `best` falls back to the first result. */
export function stillView(layout: Layout, device: Device, best: string | null, results: readonly string[] = []): View {
  const code = [best, ...results].find((c) => c != null && layout.index.has(c)) ?? null;
  const d = code === null ? null : layout.dots[layout.index.get(code)!];
  return {
    device,
    turn: device === "phone" ? phoneTurn(layout, code) : 0,
    needle: (code && needleTo(layout, code)) || { az: 0, reach: 0.5 },
    best: code ? [{ code, amount: 1 }] : [],
    results: [{ codes: results, amount: 1 }],
    pale: results.length > 0 ? 1 : 0,
    bands: d ? [{ sector: d.sector, amount: 1 }] : [],
  };
}

const PALE = 0.26;
const NEAR = 0.222; // how far around the pointer dots stand up
const INKS: Record<Load, Ink> = { low: "good", normal: "chart-normal", high: "bad" };
const LOADS: Load[] = ["normal", "low", "high"];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

class Camera {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  constructor(f: Frame, scale: number, shift: { x: number; y: number }) {
    this.x = f.cx + shift.x;
    this.y = f.cy + shift.y;
    this.r = f.r * scale;
  }
  /** Position on a plane (angle, distance, height above it) → space. */
  at(p: Plane, az: number, r: number, h: number): V3 {
    const [s, c] = [Math.sin(az) * r, Math.cos(az) * r];
    return [p.x[0] * s + p.y[0] * c + p.n[0] * h, p.x[1] * s + p.y[1] * c + p.n[1] * h, p.x[2] * s + p.y[2] * c + p.n[2] * h];
  }
  size(v: V3) {
    return CAMERA / (CAMERA - v[2]);
  }
  px(v: V3): [number, number] {
    const s = this.size(v) * this.r;
    return [this.x + v[0] * s, this.y - v[1] * s];
  }
  /** Part of a circle on a plane as curves; continues `path` with a line, or starts it. */
  arc(path: Path, p: Plane, r: number, h: number, from: number, to: number) {
    const n = Math.max(1, Math.ceil(Math.abs(to - from) / 0.42));
    const step = (to - from) / n;
    const point = (az: number) => {
      const v = this.at(p, az, r, h);
      const d = this.at(p, az + Math.PI / 2, r, 0); // the way the point moves
      const k = CAMERA / (CAMERA - v[2]);
      const [x, y] = [this.x + v[0] * k * this.r, this.y - v[1] * k * this.r];
      const dk = (k * d[2]) / (CAMERA - v[2]);
      return [x, y, (d[0] * k + v[0] * dk) * this.r, -(d[1] * k + v[1] * dk) * this.r];
    };
    let a = point(from);
    path.push(path.length ? 1 : 0, a[0], a[1]);
    for (let i = 1; i <= n; i++) {
      const b = point(from + step * i);
      path.push(2, a[0] + (a[2] * step) / 3, a[1] + (a[3] * step) / 3, b[0] - (b[2] * step) / 3, b[1] - (b[3] * step) / 3, b[0], b[1]);
      a = b;
    }
    return path;
  }
  line(...points: V3[]): Path {
    return points.flatMap((v, i) => [i ? 1 : 0, ...this.px(v)]);
  }
  /** Text lying on a plane, reading along the circle, never upside down. */
  text(p: Plane, az: number, r: number, h: number): Matrix {
    const v = this.at(p, az, r, h);
    const [x, y] = this.px(v);
    const a = ((az % TAU) + TAU) % TAU;
    const flip = a > Math.PI / 2 && a < Math.PI * 1.5 ? -1 : 1;
    const k = this.size(v) * flip;
    const along = this.at(p, az + Math.PI / 2, 1, 0);
    const inward = this.at(p, az + Math.PI, 1, 0);
    return [along[0] * k, -along[1] * k, inward[0] * k, -inward[1] * k, x, y];
  }
}

/** Width of a text in em, near enough to tell whether it fits (Inter, 400). */
const em = (text: string) => [...text].reduce((s, c) => s + (/[ilIjtfr.,'’ ]/.test(c) ? 0.33 : /[mwMW&]/.test(c) ? 0.85 : /[A-ZÆØÅ]/.test(c) ? 0.68 : 0.57), 0);

/** Where the department names stand on the inner ring: over their sector, clear of the four bearings and of each other. `half`: half the length of a name, as an angle. */
export function ringNames(layout: Layout, size: number): { sector: number; az: number; half: number }[] {
  const placed: { sector: number; az: number; half: number }[] = [];
  const order = layout.sectors.map((s, i) => ({ s, i })).filter(({ s }) => s.name);
  for (const { s, i } of order.sort((a, b) => b.s.count - a.s.count || a.i - b.i)) {
    const half = (em(s.name!) * size) / 2 / NAMES;
    const gap = half + 0.045;
    let az = (s.from + s.to) / 2;
    const bearing = Math.round(az / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(az - bearing) < gap) az = bearing + (az < bearing ? -gap : gap);
    if (Math.abs(az - (s.from + s.to) / 2) > (s.to - s.from) / 2 + 0.03) continue;
    const apart = (a: number, b: number) => Math.abs(((a - b + Math.PI * 5) % TAU) - Math.PI);
    if (placed.some((p) => apart(p.az, az) < p.half + half + 0.03)) continue;
    placed.push({ sector: i, az, half });
  }
  return placed;
}

/** The part of a ring that lies in front of everything inside it, as [from, to]; null when all of it is behind. */
function frontArc(p: Plane, r: number): [number, number] | null {
  // Height towards the viewer along the ring: A sin az + B cos az. In front where the line of sight has passed the centre.
  const [a, b, level] = [p.x[2] * r, p.y[2] * r, (r * r) / CAMERA];
  const top = Math.hypot(a, b);
  if (top <= level) return null;
  const mid = Math.atan2(a, b);
  const half = Math.acos(level / top);
  return [mid - half, mid + half];
}

export function compassScene(layout: Layout, view: View, frame: Frame = FRAMES[view.device]): Scene {
  const look = LOOK[view.device];
  const phone = view.device === "phone";
  const cam = new Camera(frame, view.scale ?? 1, view.shift ?? { x: 0, y: 0 });
  const parts = rig(view.device, view.tilt ?? look.rest, view.tip ?? { x: 0, y: 0 });
  const { outer, inner, card } = parts;
  const turn = view.turn ?? 0;
  const marks: Mark[] = [];
  const u = cam.r / 279; // line widths and small parts follow the size of the dial
  const fine = Math.max(0.9, 1.1 * u);
  const h = CARD.h;

  const path = (p: Path, rest: Omit<Extract<Mark, { kind: "path" }>, "kind" | "path">) => marks.push({ kind: "path", path: p, ...rest });
  /** A round bar of metal: dark edge, middle tone, light stripe. */
  const bar = (p: Path, width: number) => {
    path(p, { line: "foreground", width: width * u });
    path(p, { line: "border-strong", width: Math.max(1, width - 2.4) * u });
    path(p, { line: "muted", width: width * 0.42 * u });
  };

  /** One half of a ring: its visible side wall, then its face. */
  const ring = (p: Plane, size: typeof OUTER, from: number, to: number, front: boolean, face: Ink) => {
    const r = front ? size.out : size.in;
    const wall = cam.arc(cam.arc([], p, r, size.h, from, to), p, r, -size.h, to, from);
    const spread = size.out * cam.r;
    path([...wall, 3], { metal: { side: front ? "front" : "back", x0: cam.x - spread, x1: cam.x + spread } });
    path(cam.arc([], p, r, -size.h, from, to), { line: "foreground", width: fine });
    path([...cam.arc(cam.arc([], p, size.out, size.h, from, to), p, size.in, size.h, to, from), 3], { fill: face });
    path(cam.arc([], p, size.out, size.h, from, to), { line: "foreground", width: fine });
    path(cam.arc([], p, size.in, size.h, from, to), { line: "foreground", width: fine });
  };
  const split = (p: Plane, size: typeof OUTER) => {
    const f = frontArc(p, (size.in + size.out) / 2);
    return { front: f, back: f ? ([f[1], f[0] + TAU] as [number, number]) : ([0, TAU] as [number, number]) };
  };
  const inside = (az: number, [from, to]: [number, number]) => ((((az - from) % TAU) + TAU) % TAU) <= to - from;

  // The scale on the outer ring starts where department 01 does.
  const scale = (range: [number, number]) => {
    const [short, long]: [Path, Path] = [[], []];
    const [step, major] = look.marks;
    for (let deg = 0; deg < 360; deg += step) {
      const az = (deg - 8) * DEG;
      if (!inside(az, range)) continue;
      const big = deg % major === 0;
      (big ? long : short).push(...cam.line(cam.at(outer, az, OUTER.in, OUTER.h), cam.at(outer, az, big ? 1.265 : 1.2447, OUTER.h)));
    }
    if (short.length) path(short, { line: "muted-foreground", width: 0.8 * u });
    if (long.length) path(long, { line: "foreground", width: fine });
  };
  const outerPart = (range: [number, number], front: boolean) => {
    ring(outer, OUTER, range[0], range[1], front, "card");
    scale(range);
    // The pins that carry the inner ring, at the top and the bottom.
    for (const az of [0, Math.PI]) if (inside(az, range)) bar(cam.line(cam.at(outer, az, OUTER.in, 0), cam.at(outer, az, INNER.out, 0)), 12);
  };
  const names = look.name ? ringNames(layout, look.name) : [];
  const bandOf = (s: number) => clamp01((view.bands ?? []).reduce((sum, b) => (b.sector === s ? sum + b.amount : sum), 0));
  const innerPart = (range: [number, number], front: boolean) => {
    // The pins that carry the card, left and right.
    for (const az of [Math.PI / 2, Math.PI * 1.5]) if (inside(az, range)) bar(cam.line(cam.at(card, az, CARD.out, 0), cam.at(card, az, INNER.in, 0)), 12);
    ring(inner, INNER, range[0], range[1], front, "card");
    // A name that reaches over the seam is drawn with the front half, which would cover its last letters.
    const inFront = (n: { az: number; half: number }) => !!i.front && [-n.half, 0, n.half].some((d) => inside(n.az + d, i.front!));
    for (const n of names) {
      if (inFront(n) !== front) continue;
      const on = bandOf(n.sector) > 0.5;
      marks.push({
        kind: "text", m: cam.text(inner, n.az, NAMES, INNER.h), text: layout.sectors[n.sector].name!,
        size: look.name * cam.r, weight: on ? 600 : 400, fill: on ? "foreground" : "muted-foreground",
      });
    }
    for (let k = 0; k < 4; k++) {
      const az = (k * Math.PI) / 2;
      if (!inside(az, range)) continue;
      const c = cam.at(inner, az, NAMES, INNER.h);
      const small = (r: number) => [...cam.arc([], { n: inner.n, x: inner.x, y: inner.y }, r, 0, 0, TAU), 3];
      // A small circle around `c`: the arc is drawn at the centre and moved, which is exact enough for 5 px.
      const moved = (r: number) => {
        const [k, [x, y]] = [cam.size(c), cam.px(c)];
        return mapPath(small(r), (px, py) => [x + (px - cam.x) * k, y + (py - cam.y) * k]);
      };
      path(moved(0.02), { fill: "muted", line: "foreground", width: fine });
      path(moved(0.0063), { fill: "foreground" });
    }
  };

  // ---- back to front: the bow between the hinges, the far halves of the rings, the card, the near halves
  const o = split(outer, OUTER);
  const i = split(inner, INNER);
  const behind = parts.hinge;
  const low = unit(cross(behind, unit(cross(cross(behind, [0, 0.31, 0.95]), behind))));
  const back = unit(cross(low, behind));
  const bow: Plane = { n: low, x: behind, y: back[2] < 0 ? back : mix3(back, -1, back, 0) };
  bar(cam.arc([], bow, HINGE, 0, -Math.PI / 2, Math.PI / 2), 15);
  for (const az of [Math.PI / 2, Math.PI * 1.5]) {
    bar(cam.line(cam.at(outer, az, OUTER.out, 0), cam.at(outer, az, HINGE, 0)), 12);
  }
  outerPart(o.back, false);
  innerPart(i.back, false);

  // ---- the card
  path([...cam.arc([], card, CARD.out, -h, 0, TAU), 3], { metal: { side: "front", x0: cam.x - cam.r, x1: cam.x + cam.r }, line: "foreground", width: fine });
  path([...cam.arc([], card, CARD.out, h, 0, TAU), 3], { fill: "card", line: "foreground", width: 1.4 * u });
  for (const w of RINGS) {
    const expected = w === EXPECTED;
    path([...cam.arc([], card, reach(w), h, 0, TAU), 3], { line: expected ? "muted-foreground" : "border-strong", width: Math.max(0.9, u), ...(expected && { dash: [2, 4] as [number, number] }) });
  }
  const cuts: Path = [];
  for (const s of layout.sectors) cuts.push(...cam.line(cam.at(card, s.from + turn, CARD.band, h), cam.at(card, s.from + turn, CARD.out, h)));
  path(cuts, { line: "foreground", width: fine });
  layout.sectors.forEach((s, n) => {
    const on = bandOf(n);
    if (on > 0.01) {
      path([...cam.arc(cam.arc([], card, CARD.out, h, s.from + turn, s.to + turn), card, CARD.band, h, s.to + turn, s.from + turn), 3], { fill: "inverse", alpha: on });
    }
    const mid = (s.from + s.to) / 2 + turn;
    const room = (s.to - s.from) * 0.85;
    const size = Math.min(look.number, room / em(s.code));
    if (size < look.number * 0.7) return; // a sector too thin for its number
    const full = phone && on > 0.5 && s.name && em(`${s.code} ${s.name}`) * size < room * 0.9 ? `${s.code} ${s.name}` : s.code;
    marks.push({ kind: "text", m: cam.text(card, mid, 0.9525, h), text: full, size: size * cam.r, weight: 600, fill: on > 0.5 ? "inverse-foreground" : "foreground" });
  });

  // ---- the courses
  const flat: Matrix = [card.x[0], -card.x[1], -card.y[0], card.y[1], cam.x, cam.y];
  const det = flat[0] * flat[3] - flat[1] * flat[2];
  const unflat = (x: number, y: number): [number, number] => {
    const [dx, dy] = [x - flat[4], y - flat[5]];
    return [(dx * flat[3] - dy * flat[2]) / det, (dy * flat[0] - dx * flat[1]) / det];
  };
  const raised = new Map<number, number>();
  for (const set of view.results ?? []) {
    for (const code of set.codes) {
      const n = layout.index.get(code);
      if (n !== undefined) raised.set(n, clamp01((raised.get(n) ?? 0) + set.amount));
    }
  }
  const chosen = new Map<number, number>();
  for (const b of view.best) {
    const n = layout.index.get(b.code);
    if (n !== undefined && b.amount > 0.01) chosen.set(n, clamp01((chosen.get(n) ?? 0) + b.amount));
  }
  const lying: Record<Load, number[]> = { low: [], normal: [], high: [] };
  const standing: { n: number; lift: number; r: number; glow: number }[] = [];
  const pale = view.pale ?? 0;
  const near = view.near && view.near.amount > 0.01 ? view.near : null;
  layout.dots.forEach((d, n) => {
    const az = d.az + turn;
    const [sin, cos] = [Math.sin(az) * d.r, Math.cos(az) * d.r];
    let close = 0;
    if (near) {
      const gone = Math.hypot(sin - near.x, cos - near.y);
      if (gone < NEAR) close = (1 - gone / NEAR) ** 0.8 * near.amount;
    }
    const up = Math.max(raised.get(n) ?? 0, chosen.get(n) ?? 0);
    if (up > 0.01 || close > 0.02) {
      const size = d.size * look.dot;
      standing.push({
        n,
        lift: Math.max(PIN * (chosen.get(n) ?? 0), RESULT * (raised.get(n) ?? 0), 0.1075 * close),
        r: Math.max(size + (Math.max(size, look.result) - size) * up, size * (1 + 0.35 * close)),
        glow: Math.max(up, close),
      });
      return;
    }
    // Written out, not through Camera: this runs 1,400 times a frame.
    const vx = card.x[0] * sin + card.y[0] * cos + card.n[0] * h;
    const vy = card.x[1] * sin + card.y[1] * cos + card.n[1] * h;
    const k = (CAMERA / (CAMERA - (card.x[2] * sin + card.y[2] * cos + card.n[2] * h))) * cam.r;
    const [sx, sy] = [cam.x + vx * k, cam.y - vy * k];
    const size = d.size * look.dot * k;
    if (sx < -size || sy < -size || sx > frame.w + size || sy > frame.h + size) return;
    const [fx, fy] = unflat(sx, sy);
    lying[d.load].push(Math.round(fx * 10) / 10, Math.round(fy * 10) / 10, Math.max(0.5, Math.round(size * 4) / 4));
  });
  for (const load of LOADS) if (lying[load].length) marks.push({ kind: "dots", m: flat, at: lying[load], fill: INKS[load], alpha: 1 - (1 - PALE) * pale });

  // ---- the needle's shadow lies on the card; the light comes from the upper left, whatever way the card is turned
  const needleAz = view.needle.az + turn;
  const [ns, nc] = [Math.sin(needleAz), Math.cos(needleAz)];
  const onCard = (along: number, side: number, height: number, moved = false): V3 => {
    const [x, y] = [ns * along + nc * side + (moved ? 0.055 : 0), nc * along - ns * side - (moved ? 0.06 : 0)];
    return mix3(mix3(card.x, x, card.y, y), 1, card.n, height);
  };
  const [tip, tail, wide] = [view.needle.reach, -NEEDLE.tail, NEEDLE.half];
  path([...cam.line(onCard(tip, 0, h, true), onCard(0, wide, h, true), onCard(tail, 0, h, true), onCard(0, -wide, h, true)), 3], { fill: "scrim", alpha: 0.45 });

  // ---- courses that stand up: a stalk, then the dot
  standing.sort((a, b) => a.lift - b.lift || a.n - b.n);
  const stalks: Path = [];
  const heads: { m: Mark; order: number }[] = [];
  for (const s of standing) {
    const d = layout.dots[s.n];
    const foot = cam.at(card, d.az + turn, d.r, h);
    const top = cam.at(card, d.az + turn, d.r, h + s.lift);
    const k = cam.size(top) * cam.r;
    const [x, y] = cam.px(top);
    if (x < -20 || y < -20 || x > frame.w + 20 || y > frame.h + 20) continue;
    if (s.lift > 0.008) stalks.push(...cam.line(foot, top));
    const at = (radius: number) => [...unflat(x, y), radius * k];
    const best = chosen.get(s.n) ?? 0;
    const alpha = PALE + (1 - PALE) * Math.max(1 - pale, s.glow);
    const result = raised.get(s.n) ?? 0;
    if (best <= 0.01 && result > 0.01 && raised.size <= 60) {
      // A thin edge keeps results apart that lie on each other.
      heads.push({ order: 1, m: { kind: "dots", m: flat, at: at(s.r + 0.0035), fill: "card", alpha: result } });
    }
    if (best > 0.01) {
      heads.push({ order: 2, m: { kind: "dots", m: flat, at: at(s.r + 0.0125 * best), fill: "foreground", alpha: best } });
      heads.push({ order: 2, m: { kind: "dots", m: flat, at: at(s.r + 0.007 * best), fill: "card", alpha: best } });
    }
    const last = heads[heads.length - 1];
    // Dots of one colour and strength go into one mark.
    if (best <= 0.01 && last?.order === 1 && last.m.kind === "dots" && last.m.fill === INKS[d.load] && Math.abs(last.m.alpha - alpha) < 0.08) last.m.at.push(...at(s.r));
    else heads.push({ order: best > 0.01 ? 2 : 1, m: { kind: "dots", m: flat, at: at(s.r + 0.002 * best), fill: INKS[d.load], alpha } });
  }
  if (stalks.length) path(stalks, { line: "muted-foreground", width: Math.max(0.8, u) });
  heads.sort((a, b) => a.order - b.order);
  marks.push(...heads.map((x) => x.m));

  // ---- the needle: a red half that points, a dark half behind, one side of each in the shade
  const at = (along: number, side: number) => onCard(along, side, NEEDLE.height);
  path([...cam.line(at(tail, 0), at(0, wide), at(0, -wide)), 3], { fill: "foreground" });
  path([...cam.line(at(tail, 0), at(0, wide), at(0, 0)), 3], { fill: "card", alpha: 0.2 });
  path([...cam.line(at(tip, 0), at(0, wide), at(0, -wide)), 3], { fill: "primary" });
  path([...cam.line(at(tip, 0), at(0, wide), at(0, 0)), 3], { fill: "foreground", alpha: 0.2 });
  const hub = at(0, 0);
  const [hx, hy] = cam.px(hub);
  const hk = cam.size(hub);
  path(mapPath([...cam.arc([], card, NEEDLE.pivot, 0, 0, TAU), 3], (x, y) => [hx + (x - cam.x) * hk, hy + (y - cam.y) * hk]), { fill: "card", line: "foreground", width: 1.5 * u });

  if (i.front) innerPart(i.front, true);
  if (o.front) outerPart(o.front, true);

  // ---- the two hinges
  for (const side of [-1, 1]) {
    const v: V3 = mix3(parts.hinge, HINGE * side, parts.hinge, 0);
    const [x, y] = cam.px(v);
    path(oval(x, y, 9 * u, 12 * u), { fill: "border", line: "foreground", width: 1.2 * u });
    path(oval(x - u, y - u, 4.5 * u, 6.5 * u), { fill: "card", line: "foreground", width: u });
  }
  return { w: frame.w, h: frame.h, marks };
}

/** A path as the `d` of an SVG path. */
export function pathData(p: Path): string {
  const n = (v: number) => String(Math.round(v * 10) / 10);
  let out = "";
  for (let i = 0; i < p.length; ) {
    const op = p[i++];
    out += "MLCZ"[op];
    const count = [2, 2, 6, 0][op];
    out += p.slice(i, i + count).map(n).join(" ");
    i += count;
  }
  return out;
}

function mapPath(p: Path, f: (x: number, y: number) => [number, number]): Path {
  const out: Path = [];
  for (let i = 0; i < p.length; ) {
    const op = p[i++];
    out.push(op);
    for (let n = op === 3 ? 0 : op === 2 ? 3 : 1; n > 0; n--, i += 2) out.push(...f(p[i], p[i + 1]));
  }
  return out;
}

function oval(x: number, y: number, rx: number, ry: number): Path {
  const k = 0.5523;
  return [0, x + rx, y, 2, x + rx, y + ry * k, x + rx * k, y + ry, x, y + ry, 2, x - rx * k, y + ry, x - rx, y + ry * k, x - rx, y,
    2, x - rx, y - ry * k, x - rx * k, y - ry, x, y - ry, 2, x + rx * k, y - ry, x + rx, y - ry * k, x + rx, y, 3];
}

// ---------------------------------------------------------------- the pointer

/** The place on the card under a point of the frame (1 = card radius, y up on the card); null beside the card. */
export function cardPoint(view: View, x: number, y: number, frame: Frame = FRAMES[view.device]): { x: number; y: number } | null {
  const cam = new Camera(frame, view.scale ?? 1, view.shift ?? { x: 0, y: 0 });
  const { card } = rig(view.device, view.tilt ?? LOOK[view.device].rest, view.tip ?? { x: 0, y: 0 });
  const eye: V3 = [0, 0, CAMERA];
  const ray: V3 = [(x - cam.x) / cam.r, -(y - cam.y) / cam.r, -CAMERA];
  const facing = dot(card.n, ray);
  if (Math.abs(facing) < 1e-6) return null;
  const t = (CARD.h - dot(card.n, eye)) / facing;
  const p = mix3(eye, 1, ray, t);
  const at = { x: dot(p, card.x), y: dot(p, card.y) };
  return Math.hypot(at.x, at.y) <= CARD.out ? at : null;
}

/** The course nearest to a place on the card. */
export function nearestCourse(layout: Layout, view: View, at: { x: number; y: number }): string | null {
  let [best, gone] = [null as string | null, Infinity];
  for (const d of layout.dots) {
    const az = d.az + (view.turn ?? 0);
    const g = (Math.sin(az) * d.r - at.x) ** 2 + (Math.cos(az) * d.r - at.y) ** 2;
    if (g < gone) [best, gone] = [d.code, g];
  }
  return best;
}

/** Where a course's dot stands in the frame when it is the chosen one, for the small card beside it. */
export function pinPoint(layout: Layout, view: View, code: string, frame: Frame = FRAMES[view.device]): [number, number] | null {
  const d = layout.dots[layout.index.get(code) ?? -1];
  if (!d) return null;
  const cam = new Camera(frame, view.scale ?? 1, view.shift ?? { x: 0, y: 0 });
  const { card } = rig(view.device, view.tilt ?? restTilt(view.device), view.tip ?? { x: 0, y: 0 });
  return cam.px(cam.at(card, d.az + (view.turn ?? 0), d.r, CARD.h + PIN));
}

/** The shorter way round from one angle to another (radians). */
export const shortest = (from: number, to: number) => ((((to - from) % TAU) + TAU * 1.5) % TAU) - Math.PI;
/** One calm movement: quick, then slower, never past the end (the shape of `--ease-out` in app/globals.css). */
export const calm = (p: number) => 1 - (1 - clamp01(p)) ** 4;

const between = (a: number, b: number, p: number) => a + (b - a) * p;

/** The view a part `p` (0 to 1) of the way from one view to another. Results, chosen courses and sectors fade over. */
export function blendView(a: View, b: View, p: number): View {
  if (p >= 1) return b;
  type Item = { amount: number };
  const fade = <T extends Item>(from: readonly T[] = [], to: readonly T[] = [], key: (x: T) => string): T[] => {
    const all = new Map(from.map((x) => [key(x), { ...x, amount: x.amount * (1 - p) }]));
    for (const x of to) all.set(key(x), { ...x, amount: (all.get(key(x))?.amount ?? 0) + x.amount * p });
    return [...all.values()].filter((x) => x.amount > 0.004);
  };
  const [ta, tb] = [a.tilt ?? restTilt(a.device), b.tilt ?? restTilt(b.device)];
  const [from, to] = [a.near ?? (b.near && { ...b.near, amount: 0 }), b.near ?? (a.near && { ...a.near, amount: 0 })];
  return {
    ...b,
    tilt: { outer: between(ta.outer, tb.outer, p), inner: between(ta.inner, tb.inner, p), card: between(ta.card, tb.card, p) },
    tip: { x: between(a.tip?.x ?? 0, b.tip?.x ?? 0, p), y: between(a.tip?.y ?? 0, b.tip?.y ?? 0, p) },
    turn: (a.turn ?? 0) + shortest(a.turn ?? 0, b.turn ?? 0) * p,
    needle: { az: a.needle.az + shortest(a.needle.az, b.needle.az) * p, reach: between(a.needle.reach, b.needle.reach, p) },
    best: fade(a.best, b.best, (x) => x.code),
    results: fade(a.results, b.results, (x) => x.codes.join()),
    bands: fade(a.bands, b.bands, (x) => String(x.sector)),
    pale: between(a.pale ?? 0, b.pale ?? 0, p),
    near: from && to && { x: between(from.x, to.x, p), y: between(from.y, to.y, p), amount: between(from.amount, to.amount, p) },
  };
}

/** Whether two views look the same, so that a movement may end. */
export function sameView(a: View, b: View): boolean {
  const close = (x = 0, y = 0, e = 0.002) => Math.abs(x - y) < e;
  const [ta, tb] = [a.tilt ?? restTilt(a.device), b.tilt ?? restTilt(b.device)];
  const full = (v: View) => [...v.best, ...(v.bands ?? []), ...(v.results ?? [])].every((x) => x.amount > 0.99);
  return (
    Math.abs(shortest(a.needle.az, b.needle.az)) < 0.002 && close(a.needle.reach, b.needle.reach) && Math.abs(shortest(a.turn ?? 0, b.turn ?? 0)) < 0.002 &&
    close(ta.outer, tb.outer, 0.05) && close(ta.inner, tb.inner, 0.05) && close(ta.card, tb.card, 0.05) && close(a.tip?.x, b.tip?.x, 0.05) && close(a.tip?.y, b.tip?.y, 0.05) &&
    close(a.pale, b.pale, 0.01) && close(a.near?.amount, b.near?.amount, 0.01) && close(a.near?.x, b.near?.x) && close(a.near?.y, b.near?.y) &&
    a.best.map((x) => x.code).join() === b.best.map((x) => x.code).join() && full(a)
  );
}
