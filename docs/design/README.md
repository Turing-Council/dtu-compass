# DTU Compass design system

DTU Compass is a Turing Council product, so the authority is the TC brand book v1.0 (`Turing-Council/brand-kit`). This page is the short version for people building the web app. The live reference is `/styleguide` (not indexed).

![Home, dark theme, 1440 px](img/home-1440-dark.png)

![Home, light theme, 1440 px](img/home-1440-light.png)

## Principles

- **Look and feel: see [`DESIGN.md`](../../DESIGN.md).** The canvas, surfaces, colour use, type, layout, depth and motion are specified there (ADR-011, ADR-012) and win over anything on this page. This page keeps the brand and mark rules, the token and component reference, and how each page behaves. Both themes stay: dark is the reference, light is paper and white cards (UX-03).
- **Brand first.** TC navy, white and lilac carry the interface; the four study-line colours are small accents, one per element, never text on the wrong background (contrast rules below). The real TC logo files only, never redrawn. Calm and dense: left-aligned, mono labels, tabular figures, no emoji labels.
- **Honest numbers (UX-05).** Every metric shows its sample size; small samples are marked in text, not only colour.
- **Colour is never the only signal (UX-01).** Failing grades are hatched, labelled and explained in a legend; status is text with a coloured dot.
- **Sample data is fictional.** Anything illustrative uses the made-up course `00000 Example course` and says "Sample data" in the visible heading and the screen-reader caption, never a real course code.

## Mark

**Draft, pending approval by TC's Head of Marketing & Communications (#26).** The DTU Compass mark is an isometric compass rose. The four study lines are full-colour isometric tiles at the cardinal points, in the same order and proportion as the tiles on top of the TC cube (MMC north, AS east, CSE south, HCAI west). A one-ended needle on the cube's 30° isometric axis points north-east. It is built from two flat facets, white and lilac, like the lit and shaded faces of the cube: no gradient, no dial, no red/white split. At 32 px and below a simplified drawing is used (bigger tiles, stubbier needle, no rounded detail; `CompassMark small`, `dtu-compass-favicon.svg`). Using all four line colours in one mark is whole-council use and is flagged in #26.

| File (`assets/brand/`) | Use |
|---|---|
| `dtu-compass-mark.svg` | App icon / mark on light backgrounds (navy rounded tile) |
| `dtu-compass-mark-on-navy.svg` | Mark on navy, no tile |
| `dtu-compass-favicon.svg` | Favicon: the small-size drawing, legible on light and dark browser tabs |
| `dtu-compass-mark-square.svg` | Full-bleed square (apple-touch-icon, maskable icon) |
| `dtu-compass-lockup-{dark,light}[-bg].svg` | Endorsed lockup: "DTU Compass" + "by Turing Council" with the real TC cube. Use at 128 px tall or more so the cube stays above its 24 px minimum. |
| `og-template.svg` | Open Graph image, rendered to `web/app/opengraph-image.png` |
| `explorations/` | The directions considered (see below); `b-iso-rose-refined` shows the final mark at 180/32/16 px and in the lockups on navy, paper and both browser-tab colours |

Text in the masters is outlined (Poppins), so they need no fonts. The TC cube and lockups are embedded verbatim from the kit, never redrawn; the web footer uses the kit file `tc-lockup-horizontal-dark.svg` directly. Web icons (`web/app/favicon.ico`, `icon.svg`, `apple-icon.png`, `web/public/icon-*.png`) are rendered from these masters.

**Why this direction.** Three were explored (renders in `explorations/`):

1. **Bit needle** (`a-…`, first pick, dropped after review). A 3×3 bit grid on the navy tile. It fits the family, but it read as a colour palette or app grid, the dim cells disappeared, and nothing in it said "compass".
2. **Iso rose** (`b-…`, chosen and refined). It reads as a compass at once, and the isometric tiles tie it to the cube. The first sketch had a Safari-like split needle with tiny tiles. The refined version uses flat white/lilac facets in the cube's shading language, full-colour tiles, and a separate small-size drawing.
3. **Wordmark-led** (`c-…`). A Poppins "c" with one bit cell. It says nothing about TC or direction and looks like a chat badge.

## Colour tokens

Defined once in `web/app/globals.css` as `light-dark(<light>, <dark>)` and exposed to Tailwind (`bg-card`, `text-muted-foreground`, …) and shadcn. `tests/tokens.test.mjs` checks WCAG AA for every text/background pair, 3:1 for the focus ring on every surface (including navy regions), status markers and chart marks, and the brand contrast rules (`just test-web`, runs in CI).

| Token | Light | Dark | Use |
|---|---|---|---|
| `background` | Paper `#F4F4F8` | Navy 900 `#02092F` | Page: a flat canvas (DESIGN.md, ADR-012). The code still draws an aurora and dot grid on `body` until the shell unslop PR (WP-F) lands |
| `card` / `popover` | White | Navy / Navy 700 | Solid surfaces |
| `glass` / `glass-hover` / `surface-raised` | White | White 5% / 8% / Navy 700 | `surface-raised` for cards; `glass` (blur 16 px) only for floating chrome: header, ⌘K palette, assistant dock (DESIGN.md). Cards in the code stay glass until WP-F lands |
| `foreground` | Navy | White | Text |
| `muted-foreground` | Navy 500 `#2E386D` | Lilac `#C3C6EC` | Secondary text |
| `primary` | Navy | White | Primary button |
| `border` / `input` | Navy 10% / Navy 300 | White 10% / Navy 300 | Hairlines (18% on hover) / field borders (3:1) |
| `ring` | CSE blue `#2F3EEA` | Focus `#6F7BFF` | Focus outline, plus a soft halo and shadow |
| `link` | CSE blue | Lilac | Links |
| `success` / `warning` / `destructive` (= `error`) | AS 2 `#12796B` / HCAI 2 `#8C4840` / HCAI 2 | AS green / HCAI orange / Error `#FF8A7A` | Status **markers** only (dots, borders), never text |
| `chart-bar` / `chart-pass` / `chart-fail` | Navy / AS 2 / HCAI 2 | Lilac / AS green / HCAI orange | Grade bars: 7-step solid, Pass of a pass/fail group dotted, failing grades hatched (never the same tone, §5 #18) |

Brand rules the tokens obey: blue and purple are never text on navy; orange, green and lilac are never text on white. Status text is always `foreground`, and the colour goes on a marker next to it. The palette has no red; `destructive` uses the HCAI ramp until a dedicated error colour is approved. Study-line colours are accents only, and one line's content uses only that line's colour.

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

shadcn (Base UI) components in `web/components/ui/`, restyled: `button`, `input` (native, no client JS), `badge`, `card`, `popover`, `tooltip`, `tabs`. Solid surfaces and hairlines (DESIGN.md); cards 16 px, inputs and tags 8 px, buttons pills; badges are mono caps with a study-line variant each. Use **Popover** for explanations (it works on tap and with screen readers). Use **Tooltip** only to repeat a name the control already has. Domain pieces in `web/components/`:

- `SampleSize` / `SmallSampleMarker`: the one style for sample sizes, mono `n = 812 RESPONSES` (DESIGN.md), always with the unit (`n = 1,712 GRADED IN TOTAL`), never a bare "n = 812", with the marker below 30. Below 5 students or responses, show counts instead of percentages.
- `MetricTile`: value, unit, mono label and `SampleSize`. Missing states `none`, `hidden` (3 or fewer students, CAT-11), `few` (under 5) and `passfail` (no average on a pass/fail course) keep the tile height.
- `GradeDistribution`: server-rendered SVG (PERF-03).
  - The 7-step scale and pass/fail are separate groups, each with its own n.
  - Percentages use largest-remainder rounding so each group sums to 100, plus a count under each bar.
  - Failing grades are hatched, with a minimum height so the hatch shows and a legend saying what it means.
  - Pass in a pass/fail group is green and dotted, so it never reads as a 7-step bar (§5 #18); both patterns are in the legend. Audit: `docs/a11y/j1-audit.md`.
  - States: hidden, no data, pass/fail only.
- `BitGridStrip`: decorative bit grid along an edge, drawn from static SVG files in `web/public/brand/` (`node scripts/bitgrid.mjs`; a test keeps them current). `aria-hidden`, always navy, under a third of the layout, never text on it.
- `SiteHeader`, `SiteFooter`, `SearchForm`, `ThemeToggle`, `CompassMark`.
- `InfoPopover`: metric explanations (CRS-11). A native `popover` with no client JS: Esc and tap-outside close it, and it opens under its trigger where CSS anchor positioning exists (centred otherwise).
- `CourseRow`: one dense, timetable-like search result with a single link. Slots are decoded ("Mon 8–12 · Thu 13–17"). Missing numbers say "No data", "Hidden", "Too few" (below 5 students) or "Pass/fail", never 0; a course with no numbers at all says "No grades or evaluations yet" once. Each number carries its sample size; on wide screens the unit sits in the column header.
- `WeekGrid`: the DTU slots (E1A…F5B, E7/F7) as a Mon–Fri × morning/afternoon grid, one per season, with the slot code written in each filled cell.
- `SafeHtml`: scraped DTU text (`*_untrusted`), sanitised again on render with the ingest allow-list (`sanitize-html`, server-only).

## Pages

![Course page, dark theme, 1440 px (mock API, fictional 00xxx courses)](img/course-1440-dark.png)

![Course page, light theme, 1440 px](img/course-1440-light.png)

- `/search`: one GET form holds the query, facets (level, language, period, ECTS, department; exam form, grading scale, slots and days under "More filters") and sort, so every state is a URL. It has one submit button. With JS, `AutoSubmit` applies changes immediately and drops empty fields from the URL. Filters come before results in the DOM: a disclosure at the top on phones, an open rail on wide screens. Zero-count options are disabled. Zero results list "Remove X → N courses".
- `/course/[code]`: the first screen answers the three questions: at-a-glance tiles, then "Fits your week" (one line per period, e.g. "Autumn: Mon 8–12, Thu 13–17", plus the week grid) and "Before you start" (one heading per kind: prerequisite groups, "or" inside a group, "and" between groups, then DTU's free-text hints as a short list). Empty grade and evaluation sections are left out; the tiles say what is missing, once. Below: per-term grade distributions with a term switcher (`?term=`, plain links), the all-terms table (a focusable horizontal scroller), answer distributions per evaluation question, leads-to, "Similar courses" (CRS-09: `recommend_courses` with the course as the basket, top 5 as search rows, the same for every viewer so the page stays cacheable; started alongside the course lookup and cancelled after 400 ms, and left out when it fails or times out, e.g. 503 `embeddings_unavailable`), teachers, details, official text and sources. Server-rendered; its only client code is two lazy islands. The report island (`report-island.tsx`, FDB-01) is a "Report a data issue" disclosure at the end of Sources: what is wrong (schedule, prerequisites, grades or evaluations, other), an optional note with a byte counter (4 KB, UTF-8) and a honeypot field people never reach. It posts through a server function (`report-actions.ts`) that calls `report_data_issue` with the course code, kind and note only (FDB-04: never the page URL, a plan or anything from localStorage), after the same per-client limit as the other server functions (`REPORT_RATE_PER_MINUTE`, default 5; DTU egress ranges skip it) and with the visitor's address forwarded to the API's own limit (ADR-006). It says thanks, "too many reports, try again in about N min" (the API's `retry_after_seconds`) or "couldn't send" and keeps the text. The plan island (`plan-island.tsx`, CRS-03/07): "Add to plan" (pick a local plan and a term, default the next term the course is offered in) and "✓ in your plan" / "✓ passed" on prerequisite and unlock chips. The island loads after the page (`next/dynamic`, `ssr: false`) and marks chips with a CSS `::after` rule on their static `data-plan-chip` attribute, so the cached HTML is the same for every viewer (02-architecture §4.6) and the server-rendered chips are never touched.
- `/discover`: the recommender (REC-01…08). A basket (search-to-add over `search_courses` in `auto` mode, paste from studieplan through `parse_study_planner_text`, remove), free-text interests and the same filters as `/search` (`components/filters.tsx`). Basket and interests live in localStorage and are always posted, never put in a URL (§5). The browser can't reach the API, so the form's action is a server function (`app/(site)/discover/actions.tsx`) that calls the registry tools and returns server-rendered results; it is rate-limited per client (`lib/rate-limit.ts`, SEC-03 interim; production sets `TRUSTED_CLIENT_IP_HEADER=cf-connecting-ip` and `DISCOVER_ALLOWLIST_CIDRS` to DTU's egress ranges, see the comment in `actions.tsx`). Results are search rows (`CourseRow`: numbers with sample sizes, decoded schedule) with a rank, a label that only says where the course sits in this list ("Top match in this list", "In this list's top 5"; never a raw cosine, ADR-004), and what it is based on: said once above the list for a single input, otherwise "Based on 02105 Algorithms…" with each input's share, the top 3 and "+N more". A weak best score (`WEAK_TOP_SCORE`, uncalibrated) says "None of these is a strong match". Without JS the same form posts and pages (React's progressive enhancement); only the basket needs JS.

![Discover, light theme, 1440 px (mock API)](img/discover-1440-light.png) ![Discover, dark theme, 375 px](img/discover-375-dark.png)

![Course page, light theme, 375 px](img/course-375-light.png)

![Report a data issue, light theme, 375 px](img/report-375-light.png) ![Report a data issue, dark theme, 1440 px](img/report-1440-dark.png)

![Course page in Danish, light theme, 1440 px](img/course-da-1440-light.png) ![Course page in Danish, dark theme, 375 px](img/course-da-375-dark.png)

![How it's calculated, light theme, 1440 px](img/methodology-1440-light.png) ![Sådan regner vi, dark theme, 375 px](img/methodology-da-375-dark.png)
- `/plan`: the local study planner (PLAN-01…12, ACC-01). Up to 5 plans live in localStorage (`lib/plan.ts`: the same JSON shape as `validate_plan`'s `plan_json`, schema-versioned with a `migrate` step per version). Anything unreadable, from a newer version, or partly dropped is copied to `plans-backup` before anything is written; the store before a deletion goes to `plans-deleted`; data saved by a newer version (a higher `v`) makes the planner read-only and the course page refuse to add, so nothing here ever writes over it; a storage event from another tab that this version can't read stops saving in this tab (with a note) instead of overwriting it; a save that fails is said on screen and never followed by a navigation. Every change is a version snapshot (50 kept): undo, redo (also ⌘/Ctrl+Z, ⇧⌘/Ctrl+Shift+Z) and "restore version N" in History (a native `popover`: Escape and a click outside close it). The plan's name, undo/redo and History are always visible; its settings and export fold into "Plan options" below `lg`. The timeline is one row per semester (main term wide, its 3-week periods narrow) with one ECTS total against the per-semester target; past the target the bar runs on, hatched, and says "over by N". Multi-period courses appear in every term they occupy, labelled "5 of 10 ECTS" (ADR-003). Every course card opens to "Move to…" (pick a term, then Move: no dragging needed, WCAG 2.5.7), status, private grade (passed only) and remove; focus follows the moved card (or the term heading after a removal) and a live region says what happened. "Add course" and "Fill this term" open at full width under the semester row. "Week" shows the semester's DTU slots with clashes hatched and labelled; phones get a per-day list (UX-02). Checks: `validate_plan` after every change (debounced), grouped by term with counts (groups of more than 4 start folded), problems a filled diamond, warnings a triangle, each with its word; each issue links to its card, and "Apply fix" applies its `fix_ops` as one undo step, only on fresh results. API down or offline: the plan stays editable and the results are marked as possibly out of date. **Grades never leave the browser**: every server function gets the plan without them (and strips them again), links and "Download JSON" never carry them (PLAN-01), and an imported link's are dropped. The studieplan paste is the one exception: its text goes to `parse_study_planner_text` as pasted, which the import card says ("sent to be read, not stored"). "Fill this term" ranks `recommend_courses` with the plan as basket, limited to the term's period and free slots, and leaves out courses that would take the semester more than 5 ECTS over target (prerequisites and fit come with #84). The planner's code loads after the shell (`loader.tsx`), about 14 KB gzip.
- `/plan/import#v1.…`: the fragment never reaches a server; the page decodes it in the browser (`DecompressionStream`, capped at 4 KB compressed / 64 KB inflated), cleans it like any untrusted plan, previews and checks it, and adds it as a new plan (ACC-01). `noindex`.

![Planner, dark theme, 1440 px (mock API)](img/plan-1440-dark.png) ![Planner, light theme, 1440 px](img/plan-1440-light.png) ![Planner, dark theme, 375 px](img/plan-375-dark.png)

New-plan chooser (SHR-05a): with an approved template (left) and with none, where the template card is left out and Blank and Import lead (right):

![New-plan chooser with a template, light theme, 375 px](img/plan-start-templates-375-light.png) ![New-plan chooser without templates, light theme, 375 px](img/plan-start-none-375-light.png)

![New-plan chooser with a template, light theme, 1440 px](img/plan-start-templates-1440-light.png) ![New-plan chooser without templates, light theme, 1440 px](img/plan-start-none-1440-light.png)

- `/connect`: the public MCP URL, per-client setup and the live tool list, as glass cards with copy pills and mono tool names.
- `/account` and `/approvals`: the signed-in student's profile, personal access tokens and open agent requests. Glass cards with pill actions; mono labels for scopes. Everything is fetched by the browser, so the shells are the same for everyone. Buttons come from `components/ui/button-variants.ts` (the Button classes without `cn` or Base UI, so these routes stay light).
- `/about`, `/faq`, `/methodology`, `/data`, `/privacy` (ADM-01): a header on the canvas, then one reading column (`InfoPage`) on an opaque card (never long text on glass, DESIGN.md), at most 70ch per line, with the other pages as pills under "See also". Linked from the footer. They are plain server-rendered text. `/methodology` is the text in `web/lib/methodology.ts`, each section tied to the backend function it describes (`backend/dtuca/domain/metrics.py`, `catalogue/search.py`: average grade, pass and fail rate, rating, workload, overworked, students per term, best value) The thresholds the components apply (`MIN_SHARE_N`, `SMALL_SAMPLE`, `FEW_RESPONSES`) are not in the web: `getThresholds()` (`lib/api/client.ts`) reads them from `get_dataset_info(include=["formulas"])` once per published release (kept in the process, keyed by the release id the footer's `get_dataset_info` already returns) and the components take them as a `thresholds` prop, so changing `backend/dtuca/domain/metrics.py` changes the text and the behaviour together. Without published values the built-in fallbacks (5, 30, 10) apply. `HIDDEN_MAX_STUDENTS` is documentation only: DTU hides those grades. `/data` shows the freshness dates from `get_dataset_info`, the CC BY 4.0 licence and the credit to DTU. `/about` credits DTU Course Analyzer and Jonatan Rasmussen.

Screenshots in `img/` come from `web/e2e/mock-api.ts` (fictional courses whose codes start with 00, so no invented number sits next to a real course). Refresh them with `node web/e2e/screenshots.mjs <base-url> <dir> [routes]`; prefix `SESSION=1` for the signed-in pages (`/account`, `/approvals`), which makes the mock API answer as the signed-in student Ada, with one personal access token.

![Search, dark theme, 375 px](img/search-375-dark.png) ![Search, light theme, 1440 px](img/search-1440-light.png)

![Connect your AI, dark theme, 1440 px](img/connect-1440-dark.png)

![Account, dark theme, 1440 px](img/account-1440-dark.png) ![Account, light theme, 375 px](img/account-375-light.png)

Not found, unavailable and error states (`components/empty-state.tsx`): the compass mark in a centred glass card with a primary and a secondary pill. The mark is the brand master file (`web/public/brand/dtu-compass-mark.svg`), not the inline `CompassMark`, so the error boundaries add no client code to every route.

![Course not found, dark theme, 375 px](img/course-404-375-dark.png) ![Course not found, light theme, 375 px](img/course-404-375-light.png)

![Styleguide, dark theme](img/styleguide-1440-dark.png)

## Language (UX-04)

English is the default; Danish lives under a `/da` URL prefix (`/da/course/02105`, `/da/methodology`). The UI is translated, the course content stays in the language DTU provides, and in Danish the Danish title (`title_da`) comes first, with the English one as the subtitle.

- **Why a URL prefix.** Course pages are cached by the CDN (02-architecture §4.6). A language chosen by cookie or `Accept-Language` would make the same URL return different HTML, so the cache would have to vary on it and could serve one viewer's language to another. With the prefix, the language is a part of the URL, each version is a separate cache entry, and the HTML never depends on who asks. `?lang=` would have worked as well, but query strings are often dropped by cache keys and canonical URLs, and `/da/…` is the form search engines like for hreflang. **CDN rule:** `/da/course/*` and `/da/templates/*` need the same cache rule as `/course/*` (infra).
- **How it works.** `proxy.ts` reads the prefix and sets the request's locale (`x-locale`, from the URL only; a client-sent value is deleted). `next.config.ts` rewrites `/da/:path*` to `/:path*`, so one set of routes serves both languages. Server components get `{ locale, t, href }` from `getI18n()` (`lib/i18n-server.ts`); every internal link goes through `href()`, which adds the prefix. The UI strings are one typed dictionary in `lib/i18n.ts`: Danish must have the same shape as English, so a missing translation is a type error (and `tests/i18n.test.mjs`). No i18n library: the app has two languages, no runtime language switching, and everything is rendered on the server.
- **SEO.** `<html lang>` follows the locale. Each page has a self-referencing canonical and `hreflang` links to both versions plus `x-default` (English) (`lib/seo.ts`); the sitemap lists both versions of each page with their alternates.
- **The switch.** A plain link in the header to the same page in the other language (a full page load, so `lang` is right and it works without JS). It is a client component only because layouts persist across client-side navigation, so it reads the current path from the router. A click stores `locale` in localStorage; the head script in `theme-toggle.tsx` then sends a visitor with a stored `da` from an English URL to its `/da` twin before first paint. There is no server-side negotiation, so a first visit is always English. Crawlers have no storage, so they see every URL as written.
- **Adding a string.** Add it to both `en` and `da` in `lib/i18n.ts`. Client components don't import the dictionaries (the bundle budget); pass strings as props, or keep a few inline like `components/unavailable.tsx`.

## Motion and accessibility

Motion is opacity and transform only (DESIGN.md): buttons scale to 0.97 on press (150 ms ease-out), popovers scale in from their trigger, loading skeletons shimmer and tiles reveal in a short stagger. `prefers-reduced-motion` turns all of it off, with no shimmer, stagger or marquee movement. One focus style everywhere (2 px `ring` outline, 2 px offset, plus a soft halo): lilac on navy, blue on paper. There is a skip link and a labelled search. Theme follows the system by default. The toggle shows its state ("System", "Light", "Dark") and cycles through them; changes sync across tabs, and an inline script applies a saved choice before first paint.

## Engineering notes

- **Client JS budget (PERF-03).** `just build-web` runs `scripts/check-bundle.mjs`, which fails if a route's first-load JS (gzip) goes over the budget. Keep the shell server-rendered:
  - the client components are the theme toggle, the language switch, the route error boundaries, `AutoSubmit` (search), `CopyButton` (/connect), `DiscoverForm` (/discover, about 4 KB), and two lazily loaded islands: the planner (/plan, about 14 KB gzip after the shell) and the course page's plan island (about 8 KB gzip after the page; `next/dynamic` itself adds about 2 KB to the course route's first load);
  - the search is a plain GET form, and explanations are native popovers;
  - don't import `cn` or Base UI into client components unless needed, since `cn` alone is about 27 KB.
  - The budget is 152 KB on every route (the course page stays under 150, PERF-03). Pages render per request, so the check reads the build manifests, not HTML. It doesn't count the `nomodule` polyfill, which module-capable browsers never download.
- **Course 404s.** A thrown `notFound()` renders in Next 16.4 as `<html id="__next_error__">` with an empty body that the browser fills in: no theme script, no server-rendered content. It happens on any route, including a minimal app with a bare layout, because React's server renderer can't catch it at a not-found boundary. So the 404 isn't thrown: `proxy.ts` asks the API (`get_courses`, `detail=summary`, only on a CDN miss) whether the course and year exist and, if not, rewrites to the internal `/course-not-found` page with status 404. That page renders inside the root layout with the theme script and the CSP of any `/course` page, makes no API call (the proxy passes the "did you mean" data in a header) and is `noindex`. Malformed codes and years are a miss without a call. Only the API's own `404 course_not_found` counts as a miss (`lib/course-miss.ts`, also used by `lookupCourse`); if the API is down, or answers anything else (a routing 404 from a wrong `API_URL`, a 422, a non-JSON body), the proxy logs it and lets the request through, so the page answers 5xx and the CDN never caches a false 404. Next runs the proxy again on the rewrite target, so the first run marks the request with a per-process secret the second run checks (a client can't forge it). `/course-not-found` itself, requested directly, is a 404. The page's own `notFound()` stays as a safety net for a course that disappears between the two calls.
- **v1 URLs.** `/course/<id>` is case-insensitive (308 to upper case); `/course/xxxxx` and `/random` redirect to a random course; `/browse?…` is a 301 to `/search?…` through the mapping table in `lib/v1-redirects.ts` (v1 keeps filters as `<value>=<category>`; unmappable ones are listed in the file and dropped); `/recommender` is a 301 to `/discover` (`RECOMMENDER_TARGET`); `/faq` is a page. All of them keep the `/da` prefix.
- **Rendering.** Every page renders per request (`dynamic = "force-dynamic"` in the root layout, `cache: "no-store"` in `lib/api/client.ts`). The CDN is the only page cache (02-architecture §4.6). `cacheComponents` is off: with it on, `force-dynamic` is a build error, and a `notFound()` inside a streamed boundary would return 200.
- **API client.** `just gen-client` writes `web/lib/api/schema.d.ts` from `web/openapi.json` (never edit it by hand). `lib/api/client.ts` is a thin `openapi-fetch` wrapper that reads `API_URL` (default `http://localhost:8000`). If the API answers 503 or can't be reached, the error propagates to the route's `error.tsx`. The response is a 500 with `Cache-Control: no-store`, so the CDN never caches an outage, and the boundary shows a calm "not available right now" state. Next renders error boundaries in the browser, so without JS that page is blank. `lookupCourse` is a per-request `cache()`d lookup shared by the page and its metadata. There is no `loading.tsx`: its Suspense boundary would start streaming before `notFound()` or an error, and turn real 404s and 5xxs into 200s.
- **Security headers.** `next.config.ts` sends `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` and `Permissions-Policy`, without `X-Powered-By`.
- **AGT-13.** `tests/api-paths.test.mjs` fails if web code calls an API path that is neither in `openapi.json` nor on its allow-list (only `/v1/tools` today; add a §5.3 endpoint in the PR that first calls it).
- **CSP** ([ADR-002](../decisions/002-content-security-policy.md)). `proxy.ts` sets it per page (the `/da` prefix is stripped first, so `/da/course/*` is cached too): a per-request nonce with `'strict-dynamic'` on uncached pages, `'unsafe-inline'` scripts on CDN-cached ones (`/course/*`, `/templates/*`, `/p/*`), because Next's inline RSC payload scripts can't be hashed and a cached nonce isn't secret. No other origins, no eval, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'` everywhere. A route added to the CDN cache rule must be added to `CDN_CACHED` too.
- **`SITE_URL`.** Absolute URLs (`og:image`, canonical links, the MCP URL on `/connect`) use it. Set it as a Docker build arg (`web/Dockerfile`, default `http://localhost:3000`).

![Home, dark theme, 375 px](img/home-375-dark.png)
