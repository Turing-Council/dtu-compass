# ADR-015: UI craft guidelines and a lazily loaded motion library

- **Status:** Accepted (maintainer decision, 2026-12-17). Partly superseded by [ADR-016](016-campus-redesign.md): nothing springs or bounces, other durations and shadows, and a question window instead of holding to delete a plan. The `motion` library stands.
- **Date:** 2026-12-17
- **Related Issue / Requirement:** `UX-01`, `UX-05`, `UX-06`, `PERF-03`, ADR-002, ADR-012;
  [`docs/design/ui-craft-guidelines.md`](../design/ui-craft-guidelines.md)

## Context

The maintainer shared three short design videos (30 tips on interaction craft, motion and visual
detail) and asked for all of them to be applied across the web app, "going all in", playful
interactions included. They are written up in `docs/design/ui-craft-guidelines.md`.

Two things in the current rules stand in the way:

1. **No animation library.** The web app animates with CSS and `tw-animate-css` only. Several tips
   need what CSS does poorly: shared-element layout animations (a card growing into its detail),
   springs driven by the pointer (magnetic button, velocity tilt, rubber-band, toggle squash),
   drag with elastic limits on the planner board, and presence animations for elements that
   unmount (exits).
2. **`DESIGN.md`'s motion rules** allow only `transform` and `opacity`, frame every animation as
   feedback or spatial origin, and say nothing about holds, springs, wipes or layered shadows.

## Decision

**1. Add `motion` (the library formerly called Framer Motion), loaded lazily.** Pinned to an exact
version in `web/package.json`. It is used only from client components, through `LazyMotion` with
the `m` component and feature bundles loaded on demand (`domAnimation` for presence, gestures and
springs; `domMax` only where layout animations or drag are needed, imported with a dynamic
`import()`), so the shared first-load JS grows by the small `LazyMotion`/`m` core only. Server
components stay server components; motion lives in small client islands. `<MotionConfig
reducedMotion="user">` wraps every island so reduced motion is honoured without per-component
checks. Simple effects (press scale, popover origin, tabular numbers, shadows, masks) stay in CSS.
The first-load budget in `web/scripts/check-bundle.mjs` (200 KB gzip per route) is unchanged.

**2. `DESIGN.md` adopts the guidelines.** Its Motion and Elevation sections change as follows:
- `filter: blur()` (small elements, ≤ 200 ms) and `clip-path` / `mask` (reveals) join `transform`
  and `opacity` as animatable properties. Layout animations are allowed because the library turns
  them into transforms.
- Springs are allowed for anything the pointer drives; they settle within ~400 ms.
- "Delight" interactions are allowed where the guidelines place them (toggle squash, hold to
  confirm, magnetic CTA, velocity tilt, liquid toggle, rubber-band, button to progress, search
  expand), each once per element type and never looping.
- Floating elements (popovers, menus, the dragged planner card, the assistant dock, modals) may use
  layered neutral shadow tokens; glow and coloured shadows stay banned.
- Destructive, irreversible actions use hold to confirm with an accessible non-timed alternative.

Everything else in `DESIGN.md` and ADR-012 stands: no ambient or looping motion outside the
landing page, nothing opened from the keyboard animates, no decoration without information,
reduced motion means no movement.

## Alternatives Considered

- **CSS, View Transitions and WAAPI only:** no new dependency and no bundle cost, but springs,
  velocity, elastic drag and layout animations would each be hand-written and harder to keep
  interruptible and correct. The maintainer chose the library.
- **`motion` imported eagerly (`motion.div`):** simplest code, but ~30+ KB gzip on every route that
  touches it. Rejected in favour of `LazyMotion`.
- **A smaller spring library (`react-spring`, `popmotion`):** covers springs but not layout or
  presence animations; we would still need a second tool.

## Consequences

- One new runtime dependency, covered by Dependabot and the existing license check.
- Client islands that use motion must be lazily loaded or small; bundle checks in CI stay the
  guard. Reviewers check the anti-slop list and the guidelines' checklist on every UI PR.
- Motion components set inline `style` through the CSSOM, which the CSP (ADR-002,
  `style-src 'self' 'unsafe-inline'`) already permits.

## Revisit Trigger

Revisit if a route's first-load JS exceeds the budget because of `motion`, if the View Transitions
API covers shared-element and spring needs in all supported browsers, or if usability feedback
says the playful interactions get in the way.

## Addendum (2026-12-17)

While applying the guidelines (`feat(web): UI craft foundation`), `DESIGN.md` gained these rules, all within the
decision above:

- Colour changes (hover, state) may transition for 150 ms; Tailwind's default timing function is the house ease-out.
- Indeterminate progress only while a request is pending, never at rest.
- Hold-to-confirm fills and one-shot chart draws or mask reveals on first view are exempt from the 300 ms cap (≤ 400 ms
  for draws).
- The 1px inner top highlight on filled buttons (press depth) is feedback, not decoration (ADR-012).
- `clip-path` may animate tab and segmented-control indicators as well as reveals.
- Shared-element view transitions may carry one element across routes (card → course hero, planner Move).
- Stage the focus: the page behind a modal dims (and may step back slightly); siblings of an edited or dragged item dim
  to 60%. Dims apply to non-text or keep text at 4.5:1; no hover dims on frequently scanned lists.
- Stale lines fixed: the header is not sticky (it scrolls away), planner semesters stack vertically (the rail runs
  inside a semester), and the grade chart uses an exam-term picker, not term tabs (maintainer decision, 2026-12-12).

The shared utilities live in `web/app/globals.css`: `tactile` / `tactile-sm` / `tactile-card`, `press-highlight`,
`hit-pad`, `edge-fade-x` / `edge-fade-y` (named apart from shadcn's `scroll-fade-*`, which fades statically where
scroll-driven animations are missing), `rounded-inner`, `reveal-wipe` / `reveal-wipe-up`, `handoff`, `dim-siblings` /
`dim-siblings-hover`, the `week-wipe` keyframes, and the `--shadow-sm/md/lg/float` tokens.
