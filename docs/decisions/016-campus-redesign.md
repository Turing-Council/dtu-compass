# ADR-016: Outfit, Inter and DTU red replace the navy look

- **Status:** Accepted (maintainer, 2026-12-23)
- **Date:** 2026-12-23
- **Related Issue / Requirement:** #26, `UX-01`, `UX-02`, `UX-03`, `UX-05`, `UX-06`, `CRS-07`, `PLAN-13`, `PERF-03`, ADR-011, ADR-012, ADR-014, ADR-015

## Context

A new design of the whole site was drawn in December 2026: every page and state, for desktop and phone, from one set of parts. It
disagrees with [`DESIGN.md`](../../DESIGN.md) as ADR-011 and ADR-012 left it (Poppins, navy, a white main button, pill buttons,
study-line accents, dark as the reference), with the category colours of ADR-014, with the springs of ADR-015 and with the
design section of [`03-ux-and-product.md`](../rebuild/03-ux-and-product.md) (§6). The maintainer took the open questions on
2026-12-23.

The old look also used one colour for several jobs: orange was a study line, a warning and the electives; green was a study line,
"OK" and the polytechnical foundation (ADR-014). The new rule is one job per colour.

## Decision

`DESIGN.md` is rewritten for the new design and stays the design authority. The values live in `web/app/tokens.css`. This record
replaces the parts below; everything else in the older records stands.

| Record | Replaced | By | Still stands |
|---|---|---|---|
| ADR-011 | Navy canvas; dark is designed first and is the reference; pill buttons; the course page as a grid of tiles; the timeline planner | Warm grey page, white cards with a line, corners of 8 and 12 px, four tabs on the course page, semesters side by side. Both themes are equal and are there at launch | `DESIGN.md` is the authority; two themes with a manual switch (`UX-03`, light first since 2026-12-24, below); no invented data |
| ADR-012 | Translucent header, palette and dock; navy, white and lilac with study-line accents; the grade terrain on Home | Solid surfaces; no colour per study line; the compass on Home | The anti-slop list; 3D on the landing page only, with every guardrail; the CSP facts |
| ADR-014 (point 4) | DTU's own four hex values in the ring; tints for planned ECTS | The ring stays, in the `cat-*` tokens, which hold in both themes. Electives are pink and the thesis is purple, because orange means heavy or bad and red means press. Planned is hatched | The rule files, the model and the tools; the colours belong to the degree only; labels and a table carry the meaning |
| ADR-015 (point 2) | Springs and everything that overshoots: magnetic button, toggle squash, velocity tilt, liquid toggle, rubber-band, confirm pulse; layered shadows; hold to confirm for deleting a plan | Nothing bounces; 120, 180 and 260 ms; one soft shadow, only under what floats; a question window before a plan is deleted | The `motion` library and how it is loaded; hold to confirm in the account and approvals; reduced motion; nothing opened from the keyboard animates |
| `03-ux-and-product.md` §6 | System font at 16 px; DTU red only as the brand accent; a viridis-like metric scale | Outfit and Inter, body 15 px (16 px in fields on phones); red for everything you press; blue for good, orange for bad or heavy, grey between | Components from one library, one icon set, server-rendered charts, plain copy |

In detail:

- **Type.** Outfit for headings and big numbers, Inter for the rest. JetBrains Mono only for code text, no longer for labels,
  course codes and dates.
- **Colour.** Red is what you press and where you are, never bad news. Blue is good and information. Orange is bad or heavy. Yellow
  is a warning you can live with, and stars. Grey is normal, and failed grades.
- **Logo.** The ring with the needle is approved (#26) and replaces the draft, an isometric rose in the four study-line colours.
- **Home.** The compass is the Gimbal, a tilted dial held by two hinges. It stands still until somebody searches, points or
  scrolls.
- **Theme (maintainer, 2026-12-24).** Light is the default on every device. Until then a page without a choice followed the device.
  The menu keeps all three: "Same as device", "Light" and "Dark". A choice stays in the browser. Who chose "Same as device" before
  that day has to choose it again, because the old code saved nothing for it.
- **What stays as it is.** The donut in the plan head, in colour, and the bar for AI assistants with its row of moving logos, the
  one loop ADR-012 and the maintainer decision of 2026-12-12 left.

## Alternatives Considered

- **Keep Poppins and dark blue:** `DESIGN.md` and the pages could stay as they were. Turned down by the maintainer: Outfit, Inter
  and DTU red replace them.
- **A progress bar in place of the donut:** the new design had one in the plan head. Turned down, the donut stays.
- **The dark theme after launch:** the first plan, with only the light theme at launch. Turned down: both are there from the first
  day.
- **Another compass on Home (Globe, Field, Astrolabe, Flat):** all were drawn next to the Gimbal, which was chosen.

## Consequences

- Every page is restyled, in steps that can go live alone. Until the last step some pages still show parts of the old look; old
  token names point to the new values and go when their last use is gone.
- Both themes have to be checked for every change. `web/tests/tokens.test.mjs` checks the contrast of each pair in both.
- `primary`, `accent`, `border-strong` and `text-body` keep their names and change their meaning or size, so each use has to be
  looked at.
- The grade terrain, the magnetic button, the liquid toggle and the footer strip are removed when nothing uses them.
- The course page shows prerequisites as text and course codes, without the graph `CRS-07` asks for. The requirement has to be
  changed, or the graph comes back.
- The share images need Outfit and Inter as font files (`web/assets/fonts`, OFL).

## Revisit Trigger

Any of these:

- The compass misses the LCP or bundle budget (ADR-012).
- The first students who try the site can't tell what the colours mean, or read red as bad news.
- The Turing Council or DTU changes its brand rules for colour, type or the logo.
