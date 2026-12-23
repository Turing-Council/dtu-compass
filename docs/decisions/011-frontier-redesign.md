# ADR-011: "Frontier" visual redesign replaces the calm timetable look

- **Status:** Proposed (the maintainer asked for the redesign; to be accepted with the final PR). Partly superseded by [ADR-012](012-unslop-and-landing-3d.md): the "frontier AI product" look is dropped and 3D is allowed on the landing page. Partly superseded by [ADR-016](016-campus-redesign.md): the navy canvas, dark as the reference theme, pill buttons, the bento course page and the timeline planner are replaced.
- **Date:** 2026-12-06
- **Related Issue / Requirement:** `UX-01`, `UX-03`, `UX-05`, `UX-06`, `PERF-03`, ADR-002

## Context

`docs/design/README.md` describes the current look: light-first, navy header, "no gradients,
glass, drop shadows". The maintainer has written a new spec, [`DESIGN.md`](../../DESIGN.md), with
reference screens in the Stitch project "DTU Compass — frontier redesign": a dark-first product
look with a navy canvas, a soft aurora, glass cards, pill buttons, a bento course page, a timeline
planner and a floating assistant dock. The two documents contradict each other.

## Decision

- `DESIGN.md` is the design authority for the web app. `docs/design/README.md` keeps the brand
  and mark rules (logo files, contrast rules) and points to `DESIGN.md` for everything visual.
- Themes still follow the system setting with a manual switch (`UX-03`). "Dark-first" means the
  dark theme is designed first and is the reference; the light theme is kept and must pass the
  same WCAG checks (`tests/tokens.test.mjs`).
- Depth is CSS only: translucent surfaces, hairlines, `backdrop-filter`, radial gradients and
  `perspective` transforms. **No WebGL or shader background** and no new animation or 3D
  dependency: the static gradient that `DESIGN.md` allows as the fallback is the only version.
  This keeps the bundle budget (`PERF-03`) and the CSP (ADR-002) unchanged.
- Motion is limited to opacity and transform and is switched off under
  `prefers-reduced-motion`.
- No new data is invented for the new tiles. A tile whose data the API does not return is left
  out or shows "No data yet" (`CAT-11`, `UX-05`).
- The search page's "AI overview" is an entry point into the existing assistant (`AGT-06`), not
  an answer generated on every search, so it adds no assistant cost per search (`COST-02`).

## Alternatives Considered

- **Keep the current look:** no work, but the maintainer wants the new direction.
- **WebGL/shader canvas:** closer to the reference shots, but adds a dependency, GPU cost on
  low-end phones and CSP work, for a background a gradient already gives.

## Consequences

- Every page is restyled. The redesign lands on the `feat/frontier-redesign` branch in phases and
  reaches `main` (and production, ADR-008) in one PR, so production never shows a half-done look.
- Glass surfaces need a solid fallback where `backdrop-filter` is missing, and long text sits only
  on surfaces opaque enough for 4.5:1.

## Revisit Trigger

User testing shows the dark-first look hurts readability or the bundle budget is exceeded.
