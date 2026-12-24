"use client";

import { ChartNoAxesColumnIncreasing } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { compassLayout, type CompassDepartment, type Device, FRAMES, type Load, unpackCourses, type WorkloadLimits } from "@/lib/compass";
import { fixed } from "@/lib/format";
import { CANVAS_ROOM, type Engine, startCompass } from "./engine";
import type { Chosen, CompassLiveProps } from "./island";

const WIDE = "(min-width: 1024px)"; // Tailwind's `lg`, where the stills change too
const watchWide = (done: () => void) => {
  const q = matchMedia(WIDE);
  q.addEventListener("change", done);
  return () => q.removeEventListener("change", done);
};
const codes = (found: string) => (found ? found.split(",") : []);
const WORD: Record<Load, string> = { low: "text-good-text", normal: "text-secondary-foreground", high: "text-bad-text" };
type Titles = Record<string, [title: string, average: number | null]>;

/** The compass that answers a pointer, results and scrolling: one canvas and a small card for the course under the mouse. */
export function CompassLive({ pack, departments, limits, best, results, still, courseHref, titlesHref, strings: s, tag, onChoose }: CompassLiveProps & { still: boolean }) {
  const device: Device = useSyncExternalStore(watchWide, () => matchMedia(WIDE).matches) ? "desktop" : "phone";
  const frame = FRAMES[device];
  const room = CANVAS_ROOM[device];
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hit = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const [titles, setTitles] = useState<Titles>({});
  const [chosen, setChosen] = useState<{ code: string; by: "mouse" | "touch" } | null>(null);

  // Lists arrive as new objects with each navigation; the picture starts over only when what is in them changed.
  const facts = JSON.stringify([departments, limits]);
  const layout = useMemo(() => {
    const [d, l] = JSON.parse(facts) as [CompassDepartment[], WorkloadLimits];
    return compassLayout(unpackCourses(pack), d, l);
  }, [pack, facts]);
  const found = results.join();
  const calls = useRef<{ open: (code: string, newTab: boolean) => void; enter: () => void } | null>(null);
  useLayoutEffect(() => {
    calls.current = {
      open: (code, newTab) => (newTab ? void window.open(courseHref + code, "_blank", "noopener") : router.push(courseHref + code)),
      enter: () => {
        if (titlesHref) void fetch(titlesHref).then((r) => (r.ok ? r.json() : {})).then(setTitles, () => {});
      },
    };
  });

  const aimed = useRef({ best, found }); // what the engine shows
  useLayoutEffect(() => {
    if (!box.current || !canvas.current || !hit.current) return;
    const e = startCompass({
      box: box.current, canvas: canvas.current, hit: hit.current, layout, device, still,
      best: aimed.current.best,
      results: codes(aimed.current.found),
      onChoose: (code, by) => setChosen(code ? { code, by } : null),
      onDraw: (at) => {
        const el = card.current;
        if (!el || !at || !box.current) return;
        // Beside the course and above it, so that neither the needle nor its department is covered.
        const x = at[0] > el.offsetWidth + 16 ? at[0] - el.offsetWidth - 16 : at[0] + 16;
        const above = at[1] - el.offsetHeight - 16;
        // Never above the dial, where the page cuts it off, nor above the window: then it stands under the course.
        const top = Math.max(0, -box.current.getBoundingClientRect().top);
        el.style.transform = `translate(${Math.round(x)}px, ${Math.round(above < top ? at[1] + 24 : above)}px)`;
      },
      onOpen: (code, newTab) => calls.current?.open(code, newTab),
      onEnter: () => calls.current?.enter(),
    });
    engine.current = e;
    return () => e.stop();
  }, [layout, device, still]);
  useEffect(() => {
    if (aimed.current.best === best && aimed.current.found === found) return;
    aimed.current = { best, found };
    engine.current?.aim(best, codes(found));
  }, [best, found]);

  const dot = chosen && layout.dots[layout.index.get(chosen.code) ?? -1];
  const [title, average] = (chosen && titles[chosen.code]) ?? [null, null];
  const workload = dot ? dot.workload : null;
  const tell = useRef(onChoose);
  useEffect(() => {
    tell.current = onChoose;
  });
  const code = chosen?.code ?? null;
  useEffect(() => {
    const now: Chosen | null = code && workload !== null ? { code, title, average, workload } : null;
    tell.current?.(now);
  }, [code, title, average, workload]);

  return (
    <div ref={box} aria-hidden className="relative w-full" style={{ aspectRatio: `${frame.w} / ${frame.h}` }}>
      <canvas ref={canvas} data-compass={still ? "still" : "live"} className="pointer-events-none absolute" style={{ inset: -room, width: `calc(100% + ${2 * room}px)`, height: `calc(100% + ${2 * room}px)` }} />
      <div ref={hit} className="absolute inset-0 touch-pan-y lg:inset-[6%] lg:rounded-full" />
      {chosen?.by === "mouse" && workload !== null && (
        <div ref={card} className="pointer-events-none absolute top-0 left-0 z-10 w-62 rounded-lg border bg-card px-3 py-3 text-card-foreground shadow-md">
          <p className="flex items-center gap-2.5 text-sm font-semibold">
            <span className="rounded-md bg-muted px-2.5 py-1 tabular-nums">{chosen.code}</span>
            {dot?.answers === "small" && <span className="rounded-sm bg-muted px-2 py-1 text-small text-secondary-foreground">{s.smallSample}</span>}
            {dot?.answers === "enough" && (
              <span className={WORD[dot.load]}>
                <ChartNoAxesColumnIncreasing aria-hidden className="mr-1 inline size-4 align-[-3px]" />
                {s.words[dot.load]}
              </span>
            )}
          </p>
          {title && <p className="mt-2 font-semibold">{title}</p>}
          <p className="mt-2 text-sm text-muted-foreground tabular-nums">
            {dot?.answers === "none" ? `${s.workload}: ${s.few}` : `${s.workload} ${fixed(workload, 1, tag)} ${s.of5}`}
            {average !== null && ` · ${s.average} ${fixed(average, 1, tag)}`}
          </p>
        </div>
      )}
    </div>
  );
}
