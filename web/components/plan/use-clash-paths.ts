"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * A curve on the right of a list between each pair of clashing cards. `key`: the pairs, "a>b c>d" (lib/plan-checks
 * `clashPairs`). `svg` goes on an SVG whose parent holds the `[data-card]`s; `paths` are measured from the DOM after
 * each change and on resize.
 */
export function useClashPaths(key: string) {
  const svg = useRef<SVGSVGElement>(null);
  const [paths, setPaths] = useState<string[]>([]);
  useLayoutEffect(() => {
    const list = svg.current?.parentElement;
    if (!list || !key) return setPaths([]);
    const draw = () => {
      const box = list.getBoundingClientRect();
      const mid = (id: string) => {
        const r = list.querySelector(`[data-card="${CSS.escape(id)}"]`)?.getBoundingClientRect();
        return r ? r.top + r.height / 2 - box.top : null;
      };
      const x = box.width;
      const next = key.split(" ").flatMap((p) => {
        const [a, b] = p.split(">").map(mid);
        return a == null || b == null ? [] : [`M ${x} ${a} C ${x + 14} ${a}, ${x + 14} ${b}, ${x} ${b}`];
      });
      setPaths((old) => (old.join() === next.join() ? old : next));
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(list);
    return () => ro.disconnect();
  }, [key]);
  return { svg, paths };
}
