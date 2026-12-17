"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";

const animation = () => import("./features").then((m) => m.default);
const max = () => import("./features-max").then((m) => m.default);

/**
 * The only way into the `motion` library (ADR-015). Wrap a client island that is itself lazily loaded (planner,
 * command palette, assistant panel, tour) and use `m` from "motion/react-m" inside: `LazyMotion strict` throws if
 * someone uses the eager `motion.*` components, and the feature bundle loads on demand after the island mounts.
 * `reducedMotion="user"` makes `m` components honour prefers-reduced-motion; imperative code (`animate`,
 * `useSpring`) does not get that: check `useReducedMotion()` from ../use-media there.
 * eslint (web/eslint.config.mjs) allows `motion` imports only in the lazy islands and here.
 *
 * `max`: drag and layout animations (domMax, bigger); otherwise domAnimation.
 */
export function MotionIsland({ children, max: needMax = false }: { children: ReactNode; max?: boolean }) {
  return (
    <LazyMotion features={needMax ? max : animation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
