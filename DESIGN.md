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

DTU Compass is the Turing Council's course explorer and degree planner for DTU students. The look is a dark-first "frontier AI product" (think Linear, Vercel, Perplexity) that borrows the Turing Council brand loosely: TC navy, white and lilac carry the interface, the four DTU Compute study-line colours are small accents, and JetBrains Mono marks data. It should feel fast, precise and honest. Every statistic shows the number of students it is based on (`n = 214`).

Reference screens live in the Stitch project "DTU Compass — frontier redesign": **Home — Spatial**, **Course — Bento** (and its loading state), the timeline **Planner**, and **Search** with the AI overview. Where a screen and this file disagree, this file wins.

## Colors

- **Canvas:** `background` (TC Navy 900) with a soft radial aurora at the top of the page: `accent-cse` and `on-surface-variant` at 8–15% opacity, plus a faint dot grid at ~4% white.
- **Glass surfaces:** cards are white at 4–6% opacity over the canvas with a 1px white-10% hairline and `backdrop-filter: blur(16px)`. Where blur is unavailable, fall back to `surface-raised`.
- **Text:** `on-surface` (white) for primary text, `on-surface-variant` (TC lilac) for secondary text.
- **Primary action:** solid `primary` (white) with `on-primary` text. There is no brand-coloured primary button.
- **Study-line accents:** `accent-hcai` (orange), `accent-mmc` (purple), `accent-as` (green) and `accent-cse` (blue). Use them only for tags, chart bars, card accent bars, status dots and the bit-grid motif. One accent per element.
- **Status:** green (`accent-as`) means OK. Orange (`accent-hcai`) means warning or clash. `error` is for destructive or failed states.
- **Light theme:** `light-background` (TC Paper), `light-surface` and navy text. Glass becomes white cards with a navy-10% hairline.

## Typography

- **Poppins** for everything people read. Headlines are bold with tight negative tracking. Body is regular at 16/26.
- **JetBrains Mono** (Medium, uppercase, +10% tracking) only for labels, course codes, ECTS, dates, schedule slots, sample sizes and keyboard hints (`⌘K`).
- Sentence case for headings, buttons and navigation. Uppercase is reserved for mono labels.
- Left-aligned. Centre only short hero or empty-state lines.

## Layout

- 12-column grid with a max content width of 1280px, `gutter` gutters and `margin` outer margins. Use 8 columns on tablet and 4 on mobile.
- Generous vertical rhythm: `space-xl` between page sections, `space-lg` inside cards.
- Separate sections inside a card with 1px white-10% dividers, not extra nested boxes.
- Search is a command palette: a large glass field with a `⌘K` keycap, opening a centred modal on focus or shortcut.
- **Home (spatial):** a split hero. On the left are the headline, command search and an "Ask the assistant" pill. On the right is a tilted 3D stack of three glass cards (course, evaluations, prerequisites) inside a glowing orbit ring. Below come a three-step "How it works" row joined by a light line, a timeline preview of the planner, and a slow marquee of course codes.
- **Course page (bento):** a hero (title, tags, actions) with a course-score dial on the right, over an asymmetric 12-column bento. The grade chart is 8 columns; workload and recommend take 4 columns each; evaluations and prerequisites take 6 columns each; the schedule is 8 columns and the Compass AI card 4.
- **Planner (timeline):** semesters sit on a horizontal rail of glowing nodes. Course cards hang below their semester, with curved light connectors for prerequisites and a dashed orange connector between clashing courses.
- **Search:** a large command bar, a row of filter pills, an AI overview card, then results in a two-column card grid.
- **The assistant** is a floating, centred glass dock at the bottom of the viewport. It never covers content: pages reserve its height as bottom padding.

## Elevation & Depth

- Depth comes from translucency and hairlines, not heavy shadows.
- Hover raises glass opacity to 8% and the hairline to 18%.
- Focus uses a 2px `focus` ring plus a soft navy shadow: `0 0 0 2px #6F7BFF66, 0 8px 24px #02092F99`. Focus must always be visible.
- Modals and the command palette sit on a `background` scrim at 70%.
- The hero 3D card stack uses a CSS `perspective` transform and depth blur on the back cards only. Never put body text on a blurred card.

## Shapes

- Cards, panels and modals: `rounded.lg` (16px).
- Buttons and filter chips: `rounded.full` (pill).
- Inputs and tags: `rounded.DEFAULT` (8px).
- Bit-grid cells: rounded squares with radius 20% of the cell and a gap of a quarter of the cell, as the TC brand book specifies.

## Components

- **Buttons:** primary is a white pill with navy text. Secondary is a glass pill with a white-15% border. The assistant action is a glass pill with a sparkle icon and an indigo glow.
- **Course card / row:** mono code chip, Poppins title, a one-line description, inline grade sparkbars, `Avg 7.4 · n = 312` in mono, an ECTS tag, and a `+ Plan` ghost button. The study line is a small glowing dot before the code. Never use coloured side or left-border bars on cards.
- **Metric tile:** a mono label with its `n` at the top right, a large Poppins value, and a caption underneath.
- **Grade distribution:** bars on the 7-step scale (−3, 00, 02, 4, 7, 10, 12) shaded on a lilac→white ramp, % labels above, term tabs (F24, F23 …), and an optional 6-term sparkline.
- **Evaluation meter:** label, `n`, %, and a thin rounded bar.
- **Prerequisite graph:** small glass nodes (mono code and title) with the current course highlighted, laid out from "prior knowledge" to "leads to".
- **Course-score dial:** a large ring with an indigo→white gradient, inner ticks, the average in the centre and `N = 214` under it. The pass rate sits below the ring.
- **Grade distribution:** the current term is a luminous gradient bar; the previous term shows as faint outlined ghost bars behind it. Bars fill about 85% of the tile height.
- **Evaluation arcs:** concentric rings, one per metric, on a single indigo→lilac→white ramp. Never use study-line colours here. The legend shows % and `n`.
- **Recommend dot matrix:** 100 dots, filled in lilac and empty in dim navy, labelled `82% · n = 88`.
- **Workload strip:** a heat strip on a single orange ramp with the value in hours per week.
- **Planner board:** the timeline rail described under Layout, with an ECTS gauge that glows and requirements as three small gauges in the header.
- **Assistant panel:** user bubble in `accent-cse` and assistant replies on glass. A proposed change shows "Apply change" (primary) and "Undo" (link), plus a mono `TOOL: …` trace line.
- **Tags and chips:** accent colour at 12–15% fill with a mono uppercase label.
- **Loading states (lazy loading):**
  - The shell (nav, hero title, tags and actions) renders on the server. Every data tile streams in on its own behind a Suspense boundary.
  - Skeletons keep the tile's exact size and its mono label, with placeholder shapes that match the final content (bars, an empty ring, dim dots, outlined pills) and a slow diagonal lilac shimmer.
  - Tiles reveal in a stagger (opacity and translate, 60 ms apart). Charts animate bars rising once.
  - Below-the-fold tiles, the WebGL or shader background, the marquee and the 3D hero stack load lazily: on viewport entry (IntersectionObserver) or browser idle. Until then a static gradient stands in.
  - Assistant code loads on first focus of the dock or on ⌘K. Until then the dock shows "Compass AI warming up…" with a pulsing orb.
  - An optional mono chip such as `STREAMING · 3/7 TILES` may show progress. It must never cause layout shift.
- **Footer:** wordmark, tagline "The voice of DTU Compute." and a thin four-band study-line strip along the bottom edge.

## Do's and Don'ts

- Do show a sample size next to every grade, evaluation or pass-rate figure. Show `null` data as "No data yet", never as a fake zero.
- Do keep one study-line accent per element. Use all four together only for whole-council motifs (footer strip, logo, bit grid).
- Do use the real TC logo files from the brand kit. Never redraw them.
- Don't put `accent-cse` or `accent-mmc` text on navy. They fail contrast, so use them as fills with white text.
- Don't put `accent-hcai`, `accent-as` or `on-surface-variant` text on light backgrounds.
- Don't use stock photos, decorative fonts, or gradients across body text.
- Don't let glass blur sit behind long-form text without enough opacity for 4.5:1 contrast.
- Don't animate more than opacity and transform. Respect `prefers-reduced-motion`: no shimmer, no stagger, no WebGL, no marquee motion.
- Do lazy-load anything heavy (WebGL, shaders, 3D stack, assistant, below-the-fold charts). The first paint must never wait for it. Skip WebGL on low-power devices or when `saveData` is on.
- Don't let skeletons change size when content arrives (CLS ≈ 0).
- Don't invent numbers in the AI card. Every claim cites its sample size and source, and shows no "confidence" labels.
