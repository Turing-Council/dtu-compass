import {
  blendView, calm, cardPoint, compassScene, type Device, FRAMES, type Layout, lean, nearestCourse, needleTo, pinPoint, restTilt, sameView, SCROLL_END,
  scrollScale, scrollShare, scrollTilt, shortest, stillView, type View,
} from "@/lib/compass";
import { type Colours, paint, readColours } from "./paint";

const MOVE_MS = 260; // one movement to the best result or back from the pointer; half a turn of the needle takes twice that
const FOLLOW_MS = 90; // how quickly the dial follows a pointer; it only ever comes closer, so it cannot swing past
const TURN_PX = 6; // a finger that moves this far sideways turns the needle; until then it may be scrolling the page
const SCROLL_MS = 120; // how quickly the rings follow the page: a flick or a turn of the wheel becomes one soft movement

/** px of canvas around the picture: a hinge of a tipped dial goes 11 px outside. A phone's dial is cut by the screen. */
export const CANVAS_ROOM: Record<Device, number> = { desktop: 16, phone: 0 };

export type Engine = {
  /** New results: the needle turns to `best` in one movement, or jumps there under less motion. */
  aim: (best: string | null, results: readonly string[]) => void;
  stop: () => void;
};
export type EngineOptions = {
  /** The place in the page: keeps its size and never moves, so scrolling is measured on it. */
  box: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Takes the pointer over the dial. The canvas is larger than the picture and would cover what stands beside it. */
  hit: HTMLElement;
  layout: Layout;
  device: Device;
  best: string | null;
  results: readonly string[];
  /** Less motion: draws each state at once; no pointer, no tipping while the page scrolls. */
  still: boolean;
  /** The course under the pointer, or null when there is none. */
  onChoose: (code: string | null, by: "mouse" | "touch") => void;
  /** After each picture: where the chosen course stands, px of the box. */
  onDraw: (at: [number, number] | null) => void;
  onOpen: (code: string, newTab: boolean) => void;
  onEnter: () => void;
};

/**
 * The live compass on one canvas. It draws only when something changed: a pointer, new results, scrolling, the theme, the
 * size; never when nobody touches it, off-screen or in a hidden tab (ADR-012).
 */
export function startCompass(o: EngineOptions): Engine {
  const { box, canvas, hit, layout, device } = o;
  const frame = FRAMES[device];
  const rest = restTilt(device);
  const pad = CANVAS_ROOM[device];
  const ctx = canvas.getContext("2d")!;
  let colours: Colours = readColours(box);
  let font = getComputedStyle(box).fontFamily;
  let home = stillView(layout, device, o.best, o.results); // the view without a pointer
  let view = home;
  let drawn = home;
  let move: { from: View; to: View; at: number; ms: number } | null = null;
  let pointer: { x: number; y: number; touch: boolean } | null = null; // on the screen: the dial may move under it
  let asked = home; // the last view a pointer asked for
  let chosen: string | null = null;
  let scrolled = 0; // px, as drawn: it follows the page, also from the still's pose when the page opens further down
  let onScreen = true;
  let raf = 0;
  let last = 0;

  const choose = (code: string | null, by: "mouse" | "touch") => {
    if (code === chosen) return;
    chosen = code;
    hit.style.cursor = code ? "pointer" : "";
    o.onChoose(code, by);
  };

  /** How far the page has scrolled past the compass, px; the picture changes no more after SCROLL_END. */
  const scrollTarget = () => {
    if (o.still) return 0;
    const r = box.getBoundingClientRect();
    const top = r.top + scrollY;
    // In sight when the page opens: count from the first px. Further down: from when it reaches the top.
    const start = top + r.height * 0.6 < innerHeight ? 0 : top - 72;
    return Math.min(SCROLL_END[device], Math.max(0, scrollY - start));
  };

  const draw = () => {
    if (!canvas.width) return;
    const css = box.clientWidth / frame.w;
    const scale = (canvas.width / (box.clientWidth + 2 * pad)) * css;
    if (scrolled) {
      const share = scrollShare(scrolled, device);
      const s = scrollTilt(share, device);
      const t = view.tilt ?? rest;
      drawn = {
        ...view,
        tilt: { outer: t.outer + s.outer - rest.outer, inner: t.inner + s.inner - rest.inner, card: t.card + s.card - rest.card },
        scale: scrollScale(share, device),
      };
    } else drawn = view;
    paint(ctx, compassScene(layout, drawn, frame), colours, font, scale, pad / css);
    const at = chosen ? pinPoint(layout, drawn, chosen, frame) : null;
    o.onDraw(at && [at[0] * css, at[1] * css]);
  };

  /** The view a pointer asks for: the dial leans towards it, the needle turns to the nearest course, dots stand up. */
  const towards = (client: NonNullable<typeof pointer>): View | null => {
    const p = place(client);
    const at = cardPoint(drawn, p.x, p.y, frame);
    if (!at) return null;
    const code = nearestCourse(layout, drawn, at);
    const needle = code && needleTo(layout, code);
    if (!needle) return null;
    choose(code, client.touch ? "touch" : "mouse");
    const l = lean(p.x, p.y, frame, client.touch ? 0 : 1);
    return {
      ...home,
      turn: view.turn, // a finger turns the needle, not the card under it
      tilt: { outer: rest.outer + l.tilt.outer, inner: rest.inner + l.tilt.inner, card: rest.card + l.tilt.card },
      tip: l.tip,
      needle,
      best: [{ code: code!, amount: 1 }],
      bands: [{ sector: layout.dots[layout.index.get(code!)!].sector, amount: 1 }],
      near: { ...at, amount: 1 },
    };
  };

  const tick = (now: number) => {
    const dt = Math.min(50, Math.max(0, now - last));
    last = now;
    let busy = false;
    const k = 1 - Math.exp(-dt / FOLLOW_MS);
    const target = pointer && towards(pointer);
    if (target) {
      busy = !sameView(view, target);
      view = busy ? blendView(view, target, k) : target;
      asked = target;
    } else {
      if (pointer) release();
      if (move) {
        const p = (now - move.at) / move.ms;
        view = blendView(move.from, move.to, calm(p));
        busy = p < 1;
        if (!busy) move = null;
      }
    }
    const s = scrollTarget();
    if (Math.abs(s - scrolled) > 0.5) {
      scrolled += (s - scrolled) * (1 - Math.exp(-dt / SCROLL_MS));
      busy = true;
    } else scrolled = s;
    draw();
    raf = busy ? requestAnimationFrame(tick) : 0;
  };
  const run = () => {
    if (raf || !onScreen || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };
  const pause = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const go = (to: View) => {
    const way = Math.abs(shortest(view.needle.az + (view.turn ?? 0), to.needle.az + (to.turn ?? 0)));
    move = { from: view, to, at: performance.now(), ms: MOVE_MS * (1 + way / Math.PI) };
  };
  const release = () => {
    pointer = null;
    if (!chosen) return;
    choose(null, "mouse");
    go(home);
  };

  const size = () => {
    const [w, ratio] = [box.clientWidth, Math.min(2, devicePixelRatio || 1)];
    const [cw, ch] = [Math.round((w + 2 * pad) * ratio), Math.round(((w * frame.h) / frame.w + 2 * pad) * ratio)];
    if (canvas.width === cw && canvas.height === ch) return;
    canvas.width = cw; // clears it
    canvas.height = ch;
    draw();
  };
  const repaint = () => {
    colours = readColours(box);
    font = getComputedStyle(box).fontFamily;
    run();
  };

  // ---- the pointer
  const place = (client: { x: number; y: number }) => {
    const r = canvas.getBoundingClientRect();
    const css = box.clientWidth / frame.w;
    return { x: (client.x - r.left - pad) / css, y: (client.y - r.top - pad) / css };
  };
  let wasChosen: string | null = null; // before this press: a finger chooses first, and opens with the second tap
  let press: { x: number; y: number } | null = null; // a finger that has neither tapped nor moved sideways yet
  let entered = false;
  const over = (e: PointerEvent) => {
    const touch = e.pointerType !== "mouse";
    if (e.type === "pointerdown") {
      wasChosen = chosen;
      press = touch ? { x: e.clientX, y: e.clientY } : null;
    }
    if (!entered) {
      entered = true;
      o.onEnter();
    }
    if (press && e.type !== "pointerup") {
      const across = Math.abs(e.clientX - press.x);
      if (across < TURN_PX || across <= Math.abs(e.clientY - press.y)) return;
    }
    const starts = !!press || e.type === "pointerdown"; // a mouse press, a tap, or a finger that begins to turn the needle
    press = null;
    const client = { x: e.clientX, y: e.clientY, touch };
    const p = place(client);
    if (!pointer && !cardPoint(drawn, p.x, p.y, frame)) {
      if (starts) release();
    } else {
      pointer = client;
      move = null;
      // At once, not with the next picture: a quick tap is over before that.
      if (starts) asked = towards(client) ?? asked;
    }
    run();
  };
  const tap = (e: PointerEvent) => {
    if (press) over(e);
  };
  const away = (e: PointerEvent) => {
    if (press) {
      press = null; // the finger scrolled the page: what was chosen stays
      return;
    }
    if (e.type !== "pointercancel" && e.pointerType !== "mouse") {
      // When a finger lifts, everything stays, so that its course can be read and tapped.
      if (pointer) go(asked);
      pointer = null;
    } else release();
    run();
  };
  const click = (e: MouseEvent) => {
    const touch = (e as PointerEvent).pointerType !== "mouse";
    if (chosen && (!touch || wasChosen === chosen)) o.onOpen(chosen, e.ctrlKey || e.metaKey || e.shiftKey);
  };

  // ---- everything that asks for a new picture, and its end
  const end = new AbortController();
  const on = { signal: end.signal, passive: true };
  if (!o.still) {
    hit.addEventListener("pointerdown", over, on);
    hit.addEventListener("pointermove", over, on);
    hit.addEventListener("pointerup", tap, on);
    hit.addEventListener("pointerleave", away, on);
    hit.addEventListener("pointercancel", away, on);
    hit.addEventListener("click", click, on);
    addEventListener("scroll", run, on); // `run` does nothing off-screen
  }
  document.addEventListener("visibilitychange", () => (document.hidden ? pause() : run()), on);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", repaint, on);
  const theme = new MutationObserver(repaint);
  theme.observe(document.documentElement, { attributes: true });
  const sized = new ResizeObserver(size);
  sized.observe(box);
  const seen = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen) run();
    else pause();
  });
  seen.observe(box);
  void document.fonts?.ready.then(() => !end.signal.aborted && run());
  size();

  return {
    aim(best, results) {
      home = stillView(layout, device, best, results);
      pointer = null;
      choose(null, "mouse");
      if (o.still) view = home;
      else go(home);
      run();
    },
    stop() {
      pause();
      end.abort();
      theme.disconnect();
      sized.disconnect();
      seen.disconnect();
    },
  };
}
