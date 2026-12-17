---
name: DTU Compass
colors:
  background: '#02092F'
  surface: '#030F4F'
  surface-raised: '#17225D'
  surface-high: '#2E386D'
  on-background: '#FFFFFF'
  on-surface: '#FFFFFF'
  on-surface-variant: '#C3C6EC'
  primary: '#FFFFFF'
  on-primary: '#02092F'
  outline: '#2E386D'
  focus: '#6F7BFF'
  accent-hcai: '#FC7634'
  accent-mmc: '#79238E'
  accent-as: '#1FD082'
  accent-cse: '#2F3EEA'
  error: '#FF8A7A'
  light-background: '#F4F4F8'
  light-surface: '#FFFFFF'
  light-on-surface: '#030F4F'
  light-on-surface-variant: '#2E386D'
typography:
  display:
    fontFamily: Poppins
    fontSize: 64px
    fontWeight: '700'
    lineHeight: 64px
    letterSpacing: -0.03em
  headline-lg:
    fontFamily: Poppins
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 44px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Poppins
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 34px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Poppins
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Poppins
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
  body-md:
    fontFamily: Poppins
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
  caption:
    fontFamily: Poppins
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 18px
  label:
    fontFamily: JetBrains Mono
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.1em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  full: 9999px
spacing:
  gutter: 1.5rem
  margin: 2rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Overview

DTU Compass is the Turing Council's course explorer and degree planner for DTU students. It is a tool students use to decide what to study, so the look is calm, dense and specific (`UX-06`): TC navy, white and lilac carry the interface, the four DTU Compute study-line colours are small accents, and JetBrains Mono marks data. Hierarchy comes from type, spacing and real content, not from effects. Every statistic shows the number of students it is based on (`n = 214`).

ADR-012 dropped the earlier "AI product" look (aurora, glass everywhere, glow, gradient text, sparkle icons). The Stitch project "DTU Compass — frontier redesign" predates that: use its screens for layout only, not for decoration. Where a screen and this file disagree, this file wins. The landing page (`/`) is the one place allowed to be expressive, including 3D, within the guardrails of ADR-012.

## Colors

- **Canvas:** flat `background` (TC Navy 900). No aurora, radial glow or dot grid.
- **Surfaces:** cards and panels are solid `surface` or `surface-raised` with a 1px white-10% hairline. Translucency (`backdrop-filter`) is only for chrome that floats over scrolling content: the command palette and the assistant dock (the header scrolls away with the page; its 60% tint and the MCP banner's sit on the plain canvas). Never stack translucent layers. Under `prefers-reduced-transparency` all of them become solid (`globals.css` keys this on the utilities they use).
- **Text:** `on-surface` (white) for primary text, `on-surface-variant` (TC lilac) for secondary text.
- **Primary action:** solid `primary` (white) with `on-primary` text. There is no brand-coloured primary button.
- **Study-line accents:** `accent-hcai` (orange), `accent-mmc` (purple), `accent-as` (green) and `accent-cse` (blue). Use them only for tags, chart bars, status dots and the bit-grid motif. One accent per element.
- **Status:** green (`accent-as`) means OK. Orange (`accent-hcai`) means warning or clash. `error` is for destructive or failed states.
- **Gradients** only where they encode a value (a chart ramp). Never on text, buttons or backgrounds.
- **Light theme:** `light-background` (TC Paper), `light-surface` and navy text. Cards are white with a navy-10% hairline.

## Typography

- **Poppins** for everything people read. Headlines are bold with tight negative tracking; body is regular at 16/26 with no tracking.
- **JetBrains Mono** (Medium, uppercase, +10% tracking) only for labels, course codes, ECTS, dates, schedule slots, sample sizes and keyboard hints (`⌘K`). Numbers in tables and tiles use tabular figures.
- Hierarchy from size, weight and spacing as a set; emphasise with weight, not colour.
- Headings and short centred lines use `text-wrap: balance`; paragraphs, list items and captions use `text-wrap: pretty` (both global in `globals.css`; streamed assistant text opts out so lines don't re-wrap per token).
- Every number in a column, table, tile, meter or counter, or that changes in place (ECTS totals, counts, `n = 214`, "Showing 25 of 1,204", step counters), uses tabular figures: add Tailwind's `tabular-nums` to that element. Body text stays proportional; there is no global or `.num` class. Mono text is already fixed-width.
- Sentence case for headings, buttons and navigation. Uppercase is reserved for mono labels.
- Left-aligned. Centre only short hero or empty-state lines.

## Layout

- 12-column grid with a max content width of 1280px, `gutter` gutters and `margin` outer margins. Use 8 columns on tablet and 4 on mobile.
- Vertical rhythm: `space-xl` between page sections, `space-lg` inside cards.
- Separate sections inside a card with 1px white-10% dividers, not extra nested boxes. Not everything needs a card: lists, tables and plain sections on the canvas are fine.
- Search is a command palette: a large field with a `⌘K` keycap, opening a centred modal on focus or shortcut.
- **Home** is the one expressive page (ADR-012); its design is free and is reviewed against the anti-slop list afterwards. A 3D hero needs a static fallback, and phones get a real visual too. Today the hero is the **grade terrain** (`lib/terrain.ts`): one real, large course's grade distribution per exam term as 3D bars (grade across, term in depth, share up), server-rendered as SVG and made turnable after idle. Below it, that course's own metric row, week and prerequisites, then a real starter template on the planner rail. No sample or invented data on Home.
- **Course page (bento):** a hero (title, tags, actions, a year picker, a two-line description teaser) and a row of four metric tiles (rating, workload, pass rate, average grade), over a 12-column grid ordered by what a student asks first: "Before you start" (12), then the week (8) and course details with the exam (4), then grades (8) and workload (4), evaluations (12) and the all-terms table (12). Teachers, the official text, similar courses and sources follow. "Before you start" is a graph of courses only: prerequisites → this course → what it leads to, with arcs on wide screens (solid = required, dashed = recommended, "one of" groups boxed) and a stacked list on phones; DTU's free-text hints fold away under it. Many years or exam terms use one picker ("‹ current ▾ ›": step arrows plus a dropdown of plain links), never a row of chips (maintainer decision, 2026-12-12). A tile without data keeps its size and says "No data yet".
- **Planner (timeline):** semesters stack vertically. Inside each, the semester and its three-week periods (January, June …) sit side by side on a 1px rail on wide screens and stack on phones. Course cards hang below their term, with plain 1px lines for prerequisites and a dashed orange line between clashing courses.
- **Search:** a large command bar, a row of filter pills, results in a two-column card grid. A plain "Ask about these results" link opens the assistant; no generated overview card.
- **The assistant** is a floating, centred dock at the bottom of the viewport. It never covers content: pages reserve its height as bottom padding.

## Elevation & Depth

- Depth comes from surface steps (`surface` → `surface-raised` → `surface-high`) and hairlines. No glow shadows, no coloured shadows.
- Floating elements (popovers, menus, the dragged planner card, the assistant dock, modals) may add a layered neutral shadow from the `--shadow-*` tokens: three or four faint stacked shadows, navy in the dark theme, never one big blur (ADR-015). Tailwind's `shadow-sm`, `shadow-md` and `shadow-lg` are these tokens; `shadow-float` is for chrome floating over scrolling content (dock, palette, tour card). Cards on the canvas get none.
- Filled buttons carry a 1px inner top highlight (`press-highlight`): it shows the button is raised and pressable, so it is feedback, not decoration.
- Borders and dividers are always translucent (white or navy at 10–18%), never an opaque grey, so they blend on any surface.
- Nested rounded shapes are concentric: inner radius = outer radius − padding.
- Inputs and the strong pill edge are alpha too (`--input`, `--border-strong`: navy 50% on paper, white 45% on navy for inputs) `--input` clears 3:1 on every surface in both themes and `--border-strong` does in light (`tests/tokens.test.mjs`); in dark the pill's fill, not its 15% edge, shows the control.
- Hover raises the hairline to 18% (gated behind `@media (hover: hover) and (pointer: fine)`).
- Focus uses a 2px `focus` ring plus a soft navy shadow: `0 0 0 2px #6F7BFF66, 0 8px 24px #02092F99`. Focus must always be visible.
- Modals and the command palette sit on a `background` scrim at 70%.
- Outside the landing page, depth is CSS only. On the landing page, 3D follows ADR-012: lazy, after first paint, with a static fallback.

## Shapes

- Cards, panels and modals: `rounded.lg` (16px).
- Buttons and filter chips: `rounded.full` (pill).
- Inputs and tags: `rounded.DEFAULT` (8px).
- Bit-grid cells: rounded squares with radius 20% of the cell and a gap of a quarter of the cell, as the TC brand book specifies.

## Components

- **Buttons:** primary is a white pill with navy text. Secondary is a solid `surface-raised` pill with a white-15% border. Assistant actions are secondary pills with a specific label ("Ask about this course", "Ask about my plan"). No sparkle or "AI" icon, no glow.
- **Course card / row:** mono code chip, Poppins title, a one-line description, an ECTS tag, and a `+ Plan` ghost button. The card shows four numbers, each with a small meter: average grade, pass rate, rating (five steps) and workload in words ("Higher", five steps on the orange ramp). Cards do not print `n` (maintainer decision, 2026-12-12): it is in each value's tooltip and screen-reader text, and a value from a small sample is muted. The course page and rows still show `n`. The study line is a small solid dot before the code. Never use coloured side or left-border bars on cards.
- **Metric tile:** a mono label with its `n` at the top right, a large Poppins value, and a caption underneath.
- **Grade distribution:** solid bars on the 7-step scale (−3, 00, 02, 4, 7, 10, 12) on a lilac→white ramp, % labels above, an exam-term picker ("‹ F24 ▾ ›", the one-picker rule under Layout; maintainer decision 2026-12-12), an optional 6-term sparkline. The previous term can show as faint outlined bars behind. Bars fill about 85% of the tile height.
- **Evaluation meter / arcs:** label, `n`, %, and a thin bar or one ring per metric on a single lilac ramp. Never use study-line colours here.
- **Programme ring (exception, ADR-014):** the one place DTU's category colours appear (the ring, its legend and the requirements panel's category-heading dots): programme-specific `#2F3EEA`, polytechnical foundation `#1FD082`, electives `#FC7634`, thesis `#E83F48`, with a tint for planned ECTS. Text labels, 1–2 px separators and a table fallback carry the meaning. Never use these colours anywhere else; on the board the category is a mono text tag.
- **Recommend dot matrix:** 100 dots, filled in lilac and empty in dim navy, labelled `82% · n = 88`.
- **Workload strip:** a heat strip on a single orange ramp with the value in hours per week.
- **Prerequisite graph:** small solid nodes (mono code and title) with the current course highlighted by a 2px outline, laid out from "prior knowledge" to "leads to".
- **Planner board:** the rail described under Layout, an ECTS gauge (a plain bar with the number) and the requirements as three small gauges in the header.
- **Assistant panel:** user bubble in `accent-cse` with white text, assistant replies on `surface-raised`. A proposed change shows "Apply change" (primary) and "Undo" (link), plus a mono `TOOL: …` trace line.
- **Tags and chips:** accent colour at 12–15% fill with a mono uppercase label.
- **Loading states:**
  - The shell (nav, hero title, tags and actions) renders on the server. Every data tile streams in on its own behind a Suspense boundary.
  - Skeletons keep the tile's exact size and its mono label, with placeholder shapes that match the final content (bars, an empty ring, dim dots). A slow, low-contrast shimmer is allowed; no pulsing dots or orbs.
  - Tiles may fade in with a short stagger (30–60 ms apart, opacity and a few px of translate). Charts may draw once on first view, never again on re-render.
  - Below-the-fold tiles and the landing-page 3D load lazily (IntersectionObserver or browser idle).
  - Assistant code loads on first focus of the dock or on ⌘K. Until then the dock shows its normal label and input; if a message is sent before the code is ready, the field says "Loading…".
- **Footer:** wordmark, tagline "The voice of DTU Compute." and a thin four-band study-line strip along the bottom edge.

## Motion

The detailed rules, with the reasoning behind them, are in [`docs/design/ui-craft-guidelines.md`](docs/design/ui-craft-guidelines.md) (ADR-015).

- Animate `transform` and `opacity`. `filter: blur()` is allowed on small elements (icons, labels) for at most 200 ms, `clip-path` / `mask` for reveals and for tab and segmented-control indicators, and layout animations through the `motion` library (they become transforms). Colour changes (background, border, text on hover or state) may transition for 150 ms. Name the properties; never `transition: all`.
- Shared-element view transitions may carry an element across routes (a course card growing into the course page's hero, a planner card moving between terms): one named element per transition, off under reduced motion.
- Every animation has a purpose: feedback (buttons scale to 0.97 on press, 150 ms; small icon buttons and chips to 0.96), spatial origin (popovers and menus scale from 0.95 at their trigger), continuity (the same element grows, morphs or hands off instead of being swapped), or avoiding a jarring change. "It looks nice" is not a purpose on a page people use daily.
- UI transitions stay under 300 ms and ease out (`cubic-bezier(0.23, 1, 0.32, 1)`; it is Tailwind's default timing function here, and `ease-out` means this curve). Exempt from the 300 ms cap: hold-to-confirm fills (they track the hold), one-shot chart draws and mask reveals on first view (up to 400 ms). Pointer-driven motion (drag, magnetic pull, tilt, squash) uses springs that settle within ~400 ms. Never ease-in; `linear` only for progress that tracks real time. Exits are faster than entries.
- Indeterminate progress (a moving bar, a shimmer on a pending label) runs only while a request is actually pending, never as a resting state.
- Successes confirm physically: a check draws and the control pulses once. Icon swaps crossfade with scale and blur.
- Destructive, irreversible actions use hold to confirm (the fill drains back if released early), with a non-timed alternative for keyboard and assistive tech.
- Delight interactions are allowed where the guidelines place them (toggle squash, magnetic primary CTA, velocity tilt, liquid save toggle, rubber-band at drag limits, button to progress, search expand). Hover-driven ones only for `(hover: hover) and (pointer: fine)`.
- Stage the focus: while a modal or palette is open the page behind dims (and may step back to ~0.985 scale); while one item is edited or dragged its siblings dim to 60%. Dim only non-text, or check the dimmed text still meets 4.5:1; never hover-dim frequently scanned lists (search results).
- Nothing opened from the keyboard animates (⌘K palette, shortcuts). The more often something is used, the less it animates.
- No looping or ambient motion outside the landing page. One exception (maintainer decision, 2026-12-12): the client logos in the MCP banner under the header lift one at a time on a 3.7 s loop, and are still under reduced motion.
- `prefers-reduced-motion: reduce`: no movement, shimmer, stagger, chart draw, spring or 3D; short opacity fades may stay, and state (a check, a hold fill) stays visible.

## Do's and Don'ts

Data and honesty:
- Do show a sample size next to every grade, evaluation or pass-rate figure (on search cards, in the tooltip; see Course card). Show `null` data as "No data yet", never as a fake zero.
- Do use real data wherever the API has it: real course codes, real programme templates. No "Example course A, B, C" where 1,000+ real courses exist. Illustrations that must be fictional use `00000 Example course` and say "Sample data".
- Don't invent numbers in assistant answers. Every claim cites its sample size and source, and shows no "confidence" labels.
- Do show the product instead of describing it: a real course card beats a paragraph about course cards.

Anti-slop (ADR-012; every UI change is reviewed against this list):
- Don't add decoration that carries no information: glows, aurora, gradient text, blurred placeholder shapes, pulsing dots, orbit rings around nothing.
- Don't use sparkle icons or any symbol that stands for "AI". Name what the action does.
- Don't use the generic landing skeleton (eyebrow pill → gradient headline → three cards → three steps → CTA). For Home this is checked in the review after design, not handed to the designer as a constraint.
- Don't make every block the same rounded card. Use cards where grouping helps; otherwise headings, dividers and whitespace.
- Don't write marketing copy ("Unlock", "Seamless", "Supercharge", "AI-powered"). Short, specific, plain sentences; no emoji labels.
- Do give each page one clear most-important thing; the rest steps back.

Colour and contrast:
- Do keep one study-line accent per element. Use all four together only for whole-council motifs (footer strip, logo, bit grid).
- Do use the real TC logo files from the brand kit. Never redraw them.
- Don't put `accent-cse` or `accent-mmc` text on navy. They fail contrast, so use them as fills with white text.
- Don't put `accent-hcai`, `accent-as` or `on-surface-variant` text on light backgrounds.
- Don't put text on translucent or 3D surfaces unless it meets 4.5:1 over every possible background.
- Don't use stock photos or decorative fonts.

Performance:
- Do lazy-load anything heavy (landing-page 3D, assistant, below-the-fold charts). First paint never waits for it. Skip 3D under reduced motion, `saveData` and on low-power devices (ADR-012).
- Don't let skeletons change size when content arrives (CLS ≈ 0).
