# DTU Compass design system

DTU Compass is a Turing Council product, so the authority is the TC brand book v1.0 (`Turing-Council/brand-kit`). This page is the short version for people building the web app. The live reference is `/styleguide` (not indexed).

![Home, light theme, 1280 px](img/home-1280-light.png)

## Principles

- **Navy carries the layout, white carries the words, colour is a rare accent.** The header, footer and home hero are always navy (`scheme-dark`), in both themes.
- **Calm and dense, like a good timetable.** Left-aligned, hairline rules, mono labels, numbers in tabular figures. No gradients, glass, drop shadows, emoji labels or decorative icons.
- **Honest numbers (UX-05).** Every metric shows its sample size; small samples are marked in text, not only colour.
- **Colour is never the only signal (UX-01).** Failing grades are hatched and labelled; status badges are outlined text.

## Mark

The DTU Compass mark is a 3×3 bit grid on the TC navy tile: the four study lines sit at the cardinal points (level 2 of each ramp) and the needle, the two brightest bits, points north-east. Geometry follows the bit grid: gap = cell ÷ 4, corner radius = 20 % of the cell.

| File (`assets/brand/`) | Use |
|---|---|
| `dtu-compass-mark.svg` | App icon / mark on light backgrounds (navy rounded tile) |
| `dtu-compass-mark-on-navy.svg` | Mark on navy, no tile |
| `dtu-compass-favicon.svg` | Favicon (larger grid in the tile, readable at 16 px) |
| `dtu-compass-mark-square.svg` | Full-bleed square (apple-touch-icon, maskable icon) |
| `dtu-compass-lockup-{dark,light}[-bg].svg` | Endorsed lockup: "DTU Compass" + "by Turing Council" with the real TC cube. Use at 128 px tall or more so the cube stays above its 24 px minimum. |
| `og-template.svg` | Open Graph image, rendered to `web/app/opengraph-image.png` |
| `explorations/` | The three directions considered (see below) |

Text in the masters is outlined (Poppins), so they need no fonts. The TC cube and lockups are embedded verbatim from the kit, never redrawn; the web footer uses the kit file `tc-lockup-horizontal-dark.svg` directly. Web icons (`web/app/favicon.ico`, `icon.svg`, `apple-icon.png`, `web/public/icon-*.png`) are rendered from these masters.

**Why this direction.** Three were explored (renders in `explorations/`):

1. **Bit needle** (chosen). Built only from bit-grid cells, so it reads as TC at a glance; the four study-line cells echo the four tiles on top of the cube; it lives in the same navy tile as the TC app icon; square cells stay crisp at 16 px.
2. **Iso rose.** Four isometric tiles (cube-top proportion) around a split needle. Reads instantly as a compass, but the needle is the generic compass/Safari cliché and the small tiles vanish at favicon size.
3. **Wordmark-led.** A Poppins "c" with one bit cell. Simple, but says nothing about TC or direction and looks like a chat badge.

A first 5×5 version of the bit needle (`a0-…`) was too busy below 32 px, which led to the 3×3 grid with dimmed study lines so the needle is the brightest thing in it.

New logos need approval from TC's Head of Marketing & Communications (#26) before launch.

## Colour tokens

Defined once in `web/app/globals.css` as `light-dark(<light>, <dark>)` and exposed to Tailwind (`bg-card`, `text-muted-foreground`, …) and shadcn. `tests/tokens.test.mjs` checks WCAG AA for every text/background pair and the brand contrast rules (`just test-web`, runs in CI).

| Token | Light | Dark | Use |
|---|---|---|---|
| `background` | Paper `#F4F4F8` | Navy `#030F4F` | Page |
| `card` / `popover` | White | Navy 900 / Navy 700 | Surfaces |
| `foreground` | Navy | White | Text |
| `muted-foreground` | Navy 500 `#2E386D` | Lilac `#C3C6EC` | Secondary text |
| `primary` | Navy | White | Primary button |
| `border` / `input` | Navy 100 / Navy 300 | Navy 500 / Navy 300 | Hairlines / field borders (3:1) |
| `ring` | CSE blue `#2F3EEA` | Lilac | Focus outline |
| `link` | CSE blue | Lilac | Links |
| `success` / `warning` | AS 2 `#12796B` / HCAI 2 `#8C4840` | AS green / HCAI orange | Status text |
| `chart-bar` / `chart-fail` | Navy / HCAI 2 | Lilac / HCAI orange | Grade bars |

Brand rules the tokens obey: blue and purple are never text on navy; orange, green and lilac are never text on white (light theme uses the darker steps of the same ramps). The palette has no red; `destructive` uses the HCAI ramp until a dedicated error colour is approved. Study-line colours are accents only, and one line's content uses only that line's colour.

To make a region navy in both themes, add `scheme-dark` (the tokens are re-declared on `.scheme-dark` / `.scheme-light` for this). Avoid `dark:` utilities; use tokens.

## Type

Poppins for everything people read; JetBrains Mono Medium, caps, +10 % tracking for labels, dates, codes and numbers (`label-mono`). Both load via `next/font`.

| Utility | Spec |
|---|---|
| `text-display` | Poppins Bold 64/64, −3 % (desktop hero only; `text-h1` below `md`) |
| `text-h1` | Bold 40/44, −2 % |
| `text-h2` | SemiBold 28/34, −1 % |
| `text-body` | Regular 16/26 (default) |
| `text-caption` | Medium 13/18 |
| `label-mono` | JetBrains Mono Medium 12/16, caps, +10 % |

Merge classes with `cn` from `@/lib/utils` (it knows these size names; the bare `cn` package would treat `text-body` as a colour).

## Components

shadcn (Base UI) components in `web/components/ui/`, restyled: `button`, `input`, `badge`, `card`, `tooltip`, `tabs`. Radius 6 px, hairline borders, no shadows; badges are mono caps. Domain pieces in `web/components/`:

- `MetricTile`: value, unit, mono label, `n = …` and a "small sample" marker below 30.
- `GradeDistribution`: server-rendered SVG bars for 12 … −3 and pass/fail, percentages and grade labels, hatched failing grades, screen-reader table (PERF-03).
- `BitGridStrip`: decorative bit grid along an edge (`aria-hidden`, always navy, under a third of the layout, never text on it).
- `SiteHeader`, `SiteFooter`, `SearchForm`, `ThemeToggle`, `CompassMark`.

![Styleguide, dark theme](img/styleguide-1280-dark.png)

## Motion and accessibility

Restraint: buttons scale to 0.97 on press (150 ms ease-out), tooltips scale in from their trigger, colour transitions only otherwise. `prefers-reduced-motion` turns transitions off. One focus style everywhere (2 px `ring` outline, 2 px offset), a skip link, labelled search. Theme follows the system by default; the toggle cycles system → light → dark and an inline script applies a saved choice before first paint.

![Home, dark theme, 375 px](img/home-375-dark.png)
