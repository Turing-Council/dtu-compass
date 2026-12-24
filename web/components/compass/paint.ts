import { type Ink, type Mark, METAL, type Path, type Scene } from "@/lib/compass";

export type Colours = Record<Ink, string>;

const INKS: Ink[] = [
  "background", "card", "muted", "foreground", "muted-foreground", "border", "border-strong", "input",
  "inverse", "inverse-foreground", "scrim", "primary", "bad", "chart-normal", "good",
];

/** The theme's colours as the browser works them out: `light-dark()` in a variable means nothing to a canvas. */
export function readColours(el: HTMLElement): Colours {
  const probe = el.appendChild(document.createElement("span"));
  probe.style.transition = "none";
  const css = getComputedStyle(probe);
  const out = {} as Colours;
  for (const name of INKS) {
    probe.style.color = `var(--${name})`;
    out[name] = css.color;
  }
  probe.remove();
  return out;
}

function trace(ctx: CanvasRenderingContext2D, p: Path) {
  ctx.beginPath();
  for (let i = 0; i < p.length; ) {
    const op = p[i++];
    if (op === 0) ctx.moveTo(p[i], p[i + 1]);
    else if (op === 1) ctx.lineTo(p[i], p[i + 1]);
    else if (op === 2) ctx.bezierCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5]);
    else ctx.closePath();
    i += op === 3 ? 0 : op === 2 ? 6 : 2;
  }
}

const TURN = Math.PI * 2;

/** Draws a scene on a canvas: the same marks, in the same order, as CompassStill. `scale` = canvas px per scene unit, `room` = units around it. */
export function paint(ctx: CanvasRenderingContext2D, scene: Scene, colours: Colours, font: string, scale: number, room: number) {
  const flat = () => ctx.setTransform(scale, 0, 0, scale, room * scale, room * scale);
  const on = (m: Extract<Mark, { kind: "dots" | "text" }>["m"]) => {
    flat();
    ctx.transform(...m);
  };
  flat();
  ctx.clearRect(-room, -room, scene.w + 2 * room, scene.h + 2 * room);
  ctx.textAlign = "center";
  for (const m of scene.marks) {
    ctx.globalAlpha = m.alpha ?? 1;
    if (m.kind === "dots") {
      on(m.m);
      ctx.fillStyle = colours[m.fill];
      ctx.beginPath();
      for (let i = 0; i < m.at.length; i += 3) {
        ctx.moveTo(m.at[i] + m.at[i + 2], m.at[i + 1]);
        ctx.arc(m.at[i], m.at[i + 1], m.at[i + 2], 0, TURN);
      }
      ctx.fill();
      flat();
    } else if (m.kind === "text") {
      on(m.m);
      ctx.fillStyle = colours[m.fill];
      ctx.font = `${m.weight} ${m.size}px ${font}`;
      ctx.fillText(m.text, 0, m.size * 0.35);
      flat();
    } else {
      trace(ctx, m.path);
      if (m.metal) {
        const g = ctx.createLinearGradient(m.metal.x0, 0, m.metal.x1, 0);
        METAL[m.metal.side].forEach((c, i) => g.addColorStop([0, 0.45, 1][i], colours[c]));
        ctx.fillStyle = g;
        ctx.fill();
      } else if (m.fill) {
        ctx.fillStyle = colours[m.fill];
        ctx.fill();
      }
      if (m.line) {
        ctx.strokeStyle = colours[m.line];
        ctx.lineWidth = m.width ?? 1;
        ctx.setLineDash(m.dash ?? []);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;
}
