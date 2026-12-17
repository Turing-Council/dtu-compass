// Feature bundles for <MotionIsland>, each loaded with a dynamic import() so they are their own chunk (ADR-015).
// domAnimation: animate, exit/presence, gestures (hover, tap, focus, in-view). domMax adds drag and layout animations.
export { domAnimation as default } from "motion/react";
