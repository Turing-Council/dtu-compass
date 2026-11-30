# Accessibility audit: journey J1 (find a course, check it, plan a clash-free term)

Issue #67. Requirements: UX-01 (WCAG 2.2 AA), UX-02 (320 px, phone planner), UX-03 (light and dark), UX-05; spec section 5 #18 (Pass and 7 must not share a colour). Journey: `docs/rebuild/03-ux-and-product.md`, J1.

## Method

| Layer | Tool | Where |
|---|---|---|
| Automated rules | axe-core 4.x through `@axe-core/playwright`, tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` and `best-practice` | `web/e2e/a11y.spec.ts`. Runs in CI with the other e2e tests; serious and critical violations fail the build. `A11Y_ALL=1 pnpm exec playwright test e2e/a11y.spec.ts` also fails on moderate and minor ones (the audit ran in that mode). |
| Keyboard, semantics, targets, motion, reflow | Playwright scripts against the shipped standalone server and mock API | `web/e2e/a11y-keyboard.spec.ts`. Fail CI on regression. |
| Colour tokens | WCAG ratios for every pair, in both schemes | `web/tests/tokens.test.mjs` (existing; extended with `chart-pass`) |
| Text spacing (1.4.12) | One-off script: line height 1.5, letter spacing 0.12em, word spacing 0.16em, paragraph spacing 2em, at 375 px | Not kept as a test (it found nothing; the only clipped element was the intentional `sr-only` span) |
| Real screen readers | Not done here | Filed as #99 |

Pages scanned, each in light and dark (`prefers-color-scheme` emulation): `/`, `/search?q=algorithms`, a search with no results, `/course/00105`, `/da/course/00105`, `/course/00700` (pass/fail), `/discover`, `/plan` (empty), `/plan` with the example template (clashes), the same with the week view open, the same at 375 px, `/plan/import#v1.…` (preview), `/connect` and the 404 page.

Keyboard, semantics and reflow checks run on `/`, search, course (EN and DA), `/discover`, `/plan` (empty and with a plan), `/connect` and the 404.

Limits: Chromium only; 200 % zoom is checked as a 640 px viewport (what a 1280 px window shows at 200 %), not as browser zoom; no assistive technology was run.

## Findings

Severity is axe's impact where axe found it, otherwise our estimate.

| # | Finding | WCAG | Severity | Where | Status |
|---|---|---|---|---|---|
| 1 | Unit labels under the search-result column headers (`responses`, `students`) were muted text at 70 % opacity: 4.38:1 on paper, below 4.5:1. Every search and course page in light mode failed. | 1.4.3 | serious | `components/course-row.tsx` | Fixed: no opacity, full `muted-foreground` |
| 2 | Plan course card: the button's accessible name was "Edit 00101, Title" but the visible text also has the ECTS, status and "Clash". A voice-control user saying the visible words would miss. | 2.5.3 (label in name) | serious | `plan/board.tsx` | Fixed: the name is now the visible text led by a hidden "Edit"; `edit` in the dictionaries is just the verb |
| 3 | "Add a course to Autumn 2027" button: its visible text was "Add course", not part of the name. | 2.5.3 | serious | `plan/board.tsx`, `lib/i18n.ts` | Fixed: label reads "Add course to {term}" (EN and DA); e2e selectors updated |
| 4 | Pass in a pass/fail group had the same navy fill as the 7-step bars. | 1.4.1 and 1.4.11, spec section 5 #18 | serious (for the spec) | `components/grade-distribution.tsx` | Fixed, see below |
| 5 | Failed courses in the plan were dimmed with `opacity-70`, which takes their text under 4.5:1. The status says "Failed" in words anyway. | 1.4.3 | moderate | `plan/board.tsx` | Fixed: no dimming |
| 6 | The checks list went to 60 % opacity while results were stale (offline, paused): text under 4.5:1. The "may be out of date" note says it in words. | 1.4.3 | moderate | `plan/board.tsx` | Fixed: 80 %, which keeps AA on both surfaces |
| 7 | The planner's week table had no accessible name; a screen reader announced "table" with no context. | 1.3.1, 2.4.6 | moderate | `plan/board.tsx` | Fixed: `aria-label` "Week of {term}" |
| 8 | Footer links (18 px high) and "Surprise me" (18 px) were below the 24 px target size. They passed the spacing exception only by 2 px. | 2.5.8 | minor | `site-footer.tsx`, `(home)/page.tsx` | Fixed: `min-h-6` |
| 9 | Standalone links on the course page (sources, "More courses like", "Their courses") were 19 to 23 px high. | 2.5.8 | minor | `course-page.tsx` | Fixed: `min-h-6` |
| 10 | Real screen-reader behaviour of the planner's live regions and the sr-only grade table is unverified. | 4.1.3 | open question | planner, grade chart | Filed #99 |
| 11 | Pages outside J1 (info pages, `/da` home, search and plan, styleguide, error states) were not in the axe scan. | UX-01 | open question | | Done in #100, see the next section |

### Section 5 #18: Pass and 7 share a colour

The 7-step bars are solid navy (light) or lilac (dark). Pass in a pass/fail group was the same solid fill and told apart only by its label. Now each kind of bar differs in tone and in pattern:

| Bar | Tone (light / dark) | Fill |
|---|---|---|
| 7-step scale | navy `#030F4F` / lilac `#C3C6EC` (`chart-bar`) | solid |
| Pass (pass/fail) | AS green `#12796B` / `#1FD082` (`chart-pass`, new) | dots, with a solid outline |
| Fail and failing grades (00, -3) | HCAI `#8C4840` / `#FC7634` (`chart-fail`) | diagonal hatch, with a solid outline |

The legend names each pattern ("Hatched: not passed", "Dotted: passed (pass/fail)"), and every bar still carries its percentage and count as text. Green is a bar tone here, never text, so the brand rule (green never as text on white) holds. `tokens.test.mjs` checks 3:1 for `chart-pass` on card and background in both schemes and that the three tones differ; `regressions.test.mjs` pins the markup; the `bug18` e2e tests assert that the Pass bar, a 7-step bar and a Fail bar have three different computed colours, that Pass and Fail use patterns, that 7-step is solid, and that the legend names the dotted pattern.

The bars also became non-stretched SVG (percent units, no `viewBox`): with the old `preserveAspectRatio="none"` the patterns were stretched into ellipses and wide stripes.

![Pass/fail, light](img/passfail-light.png) ![Pass/fail, dark](img/passfail-dark.png)

## Pages beyond J1 (issue #100)

`e2e/a11y.spec.ts` now also scans, in light and dark: `/da`, `/da/search`, `/da/plan`, `/about`, `/faq`, `/methodology`, `/data`, `/privacy`, `/styleguide`, the course 404s (unknown course, year not offered, `/da`), the unavailable state (API answering 503 on the course page and search; a wrong `API_URL` on the course page) and the degraded home page with the API down (it has no error boundary). Each case first checks its own heading, so it can't scan some other page. `A11Y_ALL=1` found two things, both fixed:

| # | Finding | WCAG | Severity | Where | Status |
|---|---|---|---|---|---|
| 12 | The unavailable state (served by the route error boundaries) had no `<title>`: the boundary's render carries no route metadata. | 2.4.2 | serious | `components/unavailable.tsx` | Fixed: it renders its own `<title>` |
| 13 | `/styleguide` had three `search` landmarks with no distinct name (the header's and the form specimen, which shows once per theme). | 1.3.1 (best practice) | moderate | `styleguide/page.tsx` | Fixed: the specimen is `aria-hidden` and `inert` |

Nothing moderate or minor is left open on these pages. The keyboard spec (`a11y-keyboard.spec.ts`) was not extended to them.

## Checked and found fine

- Skip link: first Tab stop, visible, within the viewport, moves focus to `main`; the next Tab is inside `main`.
- Every Tab stop on the J1 pages (EN and DA course page included) has a 2 px focus ring (`:focus-visible`, `--ring`, 3:1 on every surface per `tokens.test.mjs`), stays on screen, has an accessible name, and the sequence ends (no trap). No sticky or fixed header can cover a focused element (2.4.11).
- Info popover and the planner's History popover: Enter opens, Escape closes, focus returns to the trigger. Plan cards and check groups are `aria-expanded` disclosures that work with Enter.
- Move to… works without dragging (2.5.7), announces through a polite live region and keeps focus on the moved card.
- Landmarks: one `main`, a banner, one `contentinfo`; every `nav` is named; one `h1` per page and no skipped heading level.
- Data tables (grade distributions, all-terms table, week grids) have header cells and a name. The grade chart is `aria-hidden` and has an equivalent sr-only table.
- Colour is never the only signal: clashes are a hatched edge plus the word "Clash" (card, check, week cell and phone list); issues carry a shape (diamond, triangle, circle) and the words "Problem", "Warning" or "Note"; the ECTS bar over target is hatched and says "over by N"; grade bars as above.
- Reduced motion: the global `prefers-reduced-motion` rule leaves no transition or animation longer than 1 ms and no smooth scrolling on the plan.
- Reflow: no horizontal page scroll at 320 px or 640 px on any J1 page, the plan with its week view included.
- Text spacing override (1.4.12): nothing clipped, nothing overflowing at 375 px.
- Filters' checkboxes are 16 px but sit in 36 px-high labels, so the target (the label) is large enough.
- Transient `opacity-60` on `/discover` results while a request is pending, and on disabled controls, is left: it is brief and disabled controls are exempt from contrast.
