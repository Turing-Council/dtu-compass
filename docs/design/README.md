# DTU Compass design notes

How the site looks is in [`DESIGN.md`](../../DESIGN.md), and why in [ADR-016](../decisions/016-campus-redesign.md). The parts are live on `/styleguide` (not indexed). This page has the rest: the logo files, how each page works, the two languages, and the engineering notes.

| You need | Look here |
|---|---|
| Colours, type, sizes, charts, motion, words | [`DESIGN.md`](../../DESIGN.md) |
| The value of a colour, size, shadow or time | `web/app/tokens.css`: use the token, never the value |
| A button, field, menu, window, table | `web/components/ui/` |
| A course: card, row, numbers, grades, week | `web/components/` |
| How something moves | [`ui-craft-guidelines.md`](ui-craft-guidelines.md) |
| Page changes with view transitions | [`view-transitions.md`](view-transitions.md) |

## Home

The search, the compass and the courses most students take (`SRCH-01`, `UX-01`). Code: `web/app/(home)/`, `web/components/home/`.

<img src="img/home-1440-light.png" alt="Home on a computer, light theme" width="640"> <img src="img/home-390-dark.png" alt="Home on a phone, dark theme" width="185">

- **The compass** ([ADR-012](../decisions/012-unslop-and-landing-3d.md), new look [ADR-016](../decisions/016-campus-redesign.md)). Every dot is a course: its direction is the department, its distance and colour the workload. `lib/compass.ts` works out the whole picture as a list of marks, without a browser, so the server draws it as SVG and the browser draws the same marks on a canvas. The page arrives with the SVG. The canvas (`components/compass/live.tsx`) comes when the page is idle, and draws only while something moves. With less motion, Save-Data or a weak device the SVG stays.
- **The needle** rests on 34753 Robotics, or on the most taken course with a workload when that one is missing (`RESTING` in `data.ts`). While you type it points at the first result, and the ten best are marked. The card under the search says in words what the needle points at, so nobody needs the picture.
- **Below 1024 px** the compass is cut off at the top, and the field opens the search window over the whole screen.
- **The quick filters** (Term, Level, Day and time, Workload) are the same on Home and on `/search`. "Day and time" means *all* teaching in the chosen times. The filters are links to `/search?…`, so Home itself never changes.
- **Data.** Everything on the page is kept in the server's memory per data release (`homeData()`), so a normal request asks the API nothing except the release number the footer needs anyway.

## Find courses

Searching, filtering and "Courses like these" on one page (`SRCH-01` to `SRCH-08`, `REC-01`, `REC-08`). Code: `web/app/(search)/search/`. The old addresses `/discover`, `/browse` and `/recommender` lead here.

<img src="img/search-1440-light.png" alt="Find courses on a computer, light theme" width="640"> <img src="img/search-390-dark.png" alt="Find courses on a phone, dark theme" width="185">

- **The address is the search** (`SRCH-07`): words, filters, order, and for "Courses like these" the lists `like` and `not`. `lib/search-params.ts` reads and writes it. What the catalogue doesn't know is left out, and the page says so. The server draws every state, so a search is a link, and without scripts it is a form and links.
- **Live** (`live.tsx`): a press changes the address through the router, so nothing reloads and Back works. What was pressed shows at once. The old list stays, and after 0.3 seconds the shapes of cards take its place.
- **A filter is described once:** its choices in `filterGroups()` (`data.ts`), its words and its chip in `lib/search-filters.ts`. The column on a computer, the sheet on a phone, the chips and the ways out of an empty list all read that.
- **Courses like these:** up to 20 courses in `like`. "Most like 02456" stands on a card only when that course is at least 0.01 nearer than the next one (`mostLike()` in `lib/discover.ts`), because otherwise it would be a guess. It needs the catalogue's embeddings; without them the page says so and the rest works.
- **Compare:** the courses picked for it stay in the browser (`lib/compare.ts`), and the bar at the bottom shows them on this page.

## Course page

Everything about one course (`CRS-01` to `CRS-12`). Code: `web/app/(site)/course/[code]/`, `web/components/course/`.

<img src="img/course-1440-light.png" alt="A course page on a computer, light theme" width="640"> <img src="img/course-390-dark.png" alt="A course page on a phone, dark theme" width="185">

- **Four tabs, four addresses** (`lib/course-path.ts`): `/course/02451`, `/evaluations`, `/prerequisites`, `/official`, each also for an older year (`/course/02451/2024-2025/evaluations`). One head and the facts beside it stay, only the part under the tabs changes. `?term=2025-spring` picks the term of a chart. Old links with `?year=` or a `#name` still arrive.
- **The same for everybody.** The page is drawn on the server and kept by the CDN, so nothing in it may depend on who asks. What depends on the plan in this browser ("In your plan", the overlap message, "Add to plan") comes in small client parts that read the browser after the page is there (`components/plan/use-my-plan.ts`).
- **What is slow streams in:** the names of other courses, and "Similar courses", which gets 0.4 seconds and is left out after that.
- **Grades** (`lib/grades.ts`): `gradeView()` decides once what may be said, for the card, the tile and the comparison: a full chart, a small sample, pass or fail only, too few, hidden by DTU, or none yet.
- **Prerequisites** are groups: "All of these", "One of these". Each group says how many you need. What DTU only wrote as text stands there as text.

## Saved and Compare

Courses kept in this browser, and up to four of them side by side (`SRCH-06`, `PLAN-11`). Code: `web/app/(site)/saved/`, `web/app/(site)/compare/`, `web/components/compare/`.

<img src="img/compare-1440-light.png" alt="Three courses side by side on a computer, light theme" width="640"> <img src="img/compare-390-dark.png" alt="Three courses side by side on a phone, dark theme" width="185">

- **Both lists are codes in localStorage** (`lib/saved.ts`, `lib/compare.ts`), nothing else, so they never show old numbers. `/saved` sends its codes and gets the cards back, drawn by the server. When the browser keeps nothing, the page says so.
- **The comparison is its address:** `/compare?c=02105,02452&differs=1`. The rows come from `model.tsx`. A row is "the same for all" when it says the same words for every course: 3.8 and 4.0 are both heavy. When "In short" names a course for it, it is not the same.
- **"In short"** is written by the API (`get_courses` with `include=["in_short"]`), so a machine gets the same sentence. It leaves a number out when one of the courses lacks it.
- **On a phone** two courses stand beside each other. A press on a code at the top puts that course in the place of the one shown longest.
- **One bar, one menu, one message.** The bar with the chosen courses (`components/compare-bar.tsx`), the "…" menu of a course (`components/course-menu.tsx`) and the messages (`toast()`, `components/toast.ts`) are the same on every page.

## Planner

The student's plan, semester by semester (`PLAN-01` to `PLAN-13`, `SHR-01`, `CAT-16`). Code: `web/app/(site)/plan/`, `web/components/plan/`, and `web/lib/plan*.ts` for everything that can be worked out without a browser.

<img src="img/plan-1440-light.png" alt="A plan with its semesters on a computer, light theme" width="640"> <img src="img/plan-390-dark.png" alt="A plan with its semesters on a phone, dark theme" width="185">

<img src="img/timetable-1440-light.png" alt="The timetable of one semester on a computer, light theme" width="640"> <img src="img/timetable-390-dark.png" alt="The timetable of one semester on a phone, dark theme" width="185">

- **A plan is never lost.** Without an account it lives only in this browser (localStorage `plans`). Before a stored text that can't be read is replaced, it is copied to a second key. Two tabs merge their changes. A plan written by a newer version of the site is shown and never written over.
- **One state, one step.** `use-planner.ts` holds the state and `planner-context.tsx` hands it on. Every change goes through `apply()` and is one version of the plan, so Undo and "Version history" are the same list. The message after a change can take back exactly that change, and goes away as soon as another one is made.
- **The heaviest code on the site** is a file of its own that comes after the page (`plan/loader.tsx`). Its windows are another one (`windows.tsx`, `windows-body.tsx`), and only one is open at a time.
- **What you look at is in the address:** `?view=timetable&term=autumn-2026`. `/plan#plan=<id>` opens one plan.
- **Checks** come from `validate_plan`. The browser never repeats its rules; it only words the answer (`lib/plan-checks.ts`) and offers the fixes the API names. Before a course is added, a hint about times and ECTS is worked out here, because it must be there at once.
- **Moving a course:** drag it with a mouse, or use "Move to…" in its menu, which does the same for fingers, keys and screen readers.
- **Programme rules** are JSON files (`backend/dtuca/curricula/`, [how to add one](2026-12-14-msc-programme-rules.md#adding-or-changing-a-programme)). The ring shows the four parts of the degree, each in its own colour; what is still open has the colour of its part, paler. What the rules cannot say is a list to read under "Check yourself", never a tick or a cross.
- **Sharing is a link** ([ADR-017](../decisions/017-plans-are-shared-by-link-only.md)). The plan is packed into the part of the address after `#`, which no server sees. Status and grades are two switches, both off at first. A copy starts with every course planned.

## Account, My plans and approvals

What only a signed-in student sees (`ACC-02` to `ACC-05`, `PLAN-09`, `AGT-08`). Code: `web/app/(site)/account/`, `plans/`, `approvals/`.

- **The HTML holds nothing personal.** The browser asks after the page is there (`usePersonal()` in `components/personal.tsx`), with the session cookie, through `/api/v1/*` (`lib/call-tool.ts`). `NotLoaded` draws the three other answers: not signed in, not reachable, still loading.
- **Every action is a tool of the API.** When the server refuses, its own words are shown.
- **My plans** has the plans of the account and those of this browser, with "Save to my account" beside each. A plan leaves the browser only after the server has it.
- **Approvals:** only deleting a plan waits for a yes. The button has to be held, so nobody deletes by accident.

## Assistant

A chat beside the page for signed-in students, when the API has it switched on (`AGT-06`, `AGT-08`, `AGT-10`). Code: `web/components/assistant-*.tsx`, `lib/assistant.ts`.

<img src="img/assistant-1440-light.png" alt="The assistant beside a course on a computer, light theme" width="640"> <img src="img/assistant-390-dark.png" alt="The assistant beside a course on a phone, dark theme" width="185">

- A dark button at the bottom right on `/search`, the course page, `/plan` and `/plans`. The panel's file comes when the pointer or the focus reaches the button. The conversation lasts as long as the page and is never stored.
- It knows the course or the plan on the page. A change it makes to a plan is a version like any other: the page says what changed, with Undo.
- What it writes is shown as text: bold, simple lists and links to courses on this site, nothing else (`SEC-06`). Signs of other markup become plain words (`lib/assistant.ts`).

## Pages with text

About, Methodology, FAQ, Privacy, Help, Data and Connect are server components from the same parts (`components/info-page.tsx`, `text-section.tsx`, `question.tsx`, `on-this-page.tsx`). Numbers in them (limits, dates, how many courses) come from the API, never from the text. `/privacy` describes what the code does: change it in the same pull request as the code.

<img src="img/help-1440-light.png" alt="Help on a computer, light theme" width="640"> <img src="img/help-390-dark.png" alt="Help on a phone, dark theme" width="185">

## Rules on top of `DESIGN.md`

- **One part for one thing.** Before you write a part, look on `/styleguide`. If a second page needs yours, move it to `web/components/` and show it there.
- **Honest numbers (`UX-05`).** Every number says what it is based on. Under 30 grades or answers it says "Small sample" in words. Under 5 there is no number at all. The limits for Low, High, Light and Heavy come from the API (`getThresholds()` in `web/lib/api/client.ts`), so a change in `backend/dtuca/domain/metrics.py` changes the text and the site together.
- **Sample data is fictional.** Anything made up uses `00000 Example course` or another code that starts with 00, and says "Sample data" where people and screen readers find it. Never a real course code.
- **The pictures on this page** show such courses. Take them again when a page changes: run the built site against `node web/e2e/mock-api.ts 8100` (`API_URL=http://localhost:8100`), then in `web/` `node e2e/screenshots.mjs <address of the site> ../docs/design/img [name …]`.

## Logo

A ring and a needle whose red half points up and right, approved with ADR-016 (#26). The shapes live once, in `web/lib/brand.ts`.

| File | Use |
|---|---|
| `web/components/compass-mark.tsx` | On the site: `CompassMark` alone, `Logo` with the name. Takes the colours of the theme |
| `assets/brand/dtu-compass-mark.svg` | Outside the site, on light backgrounds |
| `assets/brand/dtu-compass-mark-on-dark.svg` | Outside the site, on dark backgrounds |
| `web/app/icon.svg`, `favicon.ico`, `apple-icon.png`, `web/public/icon-*.png` | Browser tab and home screen, on white. The small sizes have a thicker ring |
| `web/app/opengraph-image.png` | The picture other apps show for a link. It has the Beta tag; `img/share-image-after-beta.png` takes its place when the beta ends |

`node web/scripts/brand-icons.mjs` draws the icon files again from `web/lib/brand.ts`. The Turing Council logo in the footer is the brand kit's own file (`Turing-Council/brand-kit`), never redrawn.

## Language (UX-04)

English is the default; Danish lives under a `/da` URL prefix (`/da/course/02105`, `/da/methodology`). The UI is translated, the course content stays in the language DTU provides, and in Danish the Danish title (`title_da`) comes first, with the English one as the subtitle.

- **Why a URL prefix.** Course pages are cached by the CDN (02-architecture §4.6). A language chosen by cookie or `Accept-Language` would make the same URL return different HTML, so the cache would have to vary on it and could serve one viewer's language to another. With the prefix, the language is a part of the URL, each version is a separate cache entry, and the HTML never depends on who asks. `?lang=` would have worked as well, but query strings are often dropped by cache keys and canonical URLs, and `/da/…` is the form search engines like for hreflang. **CDN rule:** `/da/course/*` and `/da/templates/*` need the same cache rule as `/course/*` (infra).
- **How it works.** `proxy.ts` reads the prefix and sets the request's locale (`x-locale`, from the URL only; a client-sent value is deleted). `next.config.ts` rewrites `/da/:path*` to `/:path*`, so one set of routes serves both languages. Server components get `{ locale, t, href }` from `getI18n()` (`lib/i18n-server.ts`); every internal link goes through `href()`, which adds the prefix. The UI strings are one typed dictionary in `lib/i18n.ts`: Danish must have the same shape as English, so a missing translation is a type error (and `tests/i18n.test.mjs`). No i18n library: the app has two languages, no runtime language switching, and everything is rendered on the server.
- **SEO.** `<html lang>` follows the locale. Each page has a self-referencing canonical and `hreflang` links to both versions plus `x-default` (English) (`lib/seo.ts`); the sitemap lists both versions of each page with their alternates.
- **The switch.** A plain link to the same page in the other language, in the header from 1024 px and in the menu below that (a full page load, so `lang` is right and it works without JS). It is a client component only because layouts persist across client-side navigation, so it reads the current path from the router. A click stores `locale` in localStorage; the head script in `theme-script.ts` then sends a visitor with a stored `da` from an English URL to its `/da` twin before first paint. There is no server-side negotiation, so a first visit is always English. Crawlers have no storage, so they see every URL as written.
- **Adding a string.** Add it to both `en` and `da` in `lib/i18n.ts`. Client components don't import the dictionaries (the bundle budget); pass strings as props, or keep a few inline like `components/unavailable.tsx`.

## Motion and accessibility

Motion follows [`ui-craft-guidelines.md`](ui-craft-guidelines.md) and `DESIGN.md`: nothing bounces, three speeds, and with `prefers-reduced-motion` nothing moves. There is one focus style (a 2 px `ring` outline with 2 px of space), a skip link, and a name for every icon that stands alone. The browser tests run axe in both themes and walk the pages with the keyboard (`web/e2e/a11y.spec.ts`, `a11y-keyboard.spec.ts`); `web/tests/tokens.test.mjs` checks the contrast of every pair of colours. The theme follows the system until somebody picks System, Light or Dark in the menu. The choice counts in all tabs, and an inline script applies it before first paint.

## Engineering notes

- **Client JS budget (PERF-03).** `just build-web` runs `scripts/check-bundle.mjs`, which fails if a route's first-load JS (gzip) goes over 200 KB. `/styleguide` is not counted. Pages render per request, so the check reads the build manifests, not HTML. To stay under it:
  - Server components by default. The search is a plain GET form, filters and sorting are links, and explanations are native popovers.
  - What opens or is heavy is a chunk of its own: menus, windows, the search panel, the assistant, the compass and the planner. A button loads its menu or window with `useLater` (`components/use-later.tsx`): fetched when the pointer or the focus reaches the button, or when the page is idle. When the file doesn't come (no connection, or a new version of the site), the page stays, a message says so and the next press tries again. With `next/dynamic` the whole page would turn into "Something went wrong".
  - Rows that a server function draws can need code that is still on its way. Give them a `<Suspense>` of their own (`components/plan/add-courses.tsx`) or set them in `startTransition` (`saved-list.tsx`). Otherwise the whole window or page hides for a moment, and the focus and what was typed go with it.
  - Base UI and `cn` (27 KB) stay out of what every page loads. `tests/shell-weight.test.mjs` fails when the header or the tab bar imports them.
- **Course 404s.** A thrown `notFound()` renders in Next 16.4 as `<html id="__next_error__">` with an empty body that the browser fills in: no theme script, no server-rendered content. It happens on any route, including a minimal app with a bare layout, because React's server renderer can't catch it at a not-found boundary. So the 404 isn't thrown: `proxy.ts` asks the API (`get_courses`, `detail=summary`, only on a CDN miss) whether the course and year exist and, if not, rewrites to the internal `/course-not-found` page with status 404. That page renders inside the root layout with the theme script and the CSP of any `/course` page, makes no API call (the proxy passes the "did you mean" data in a header) and is `noindex`. Malformed codes and years are a miss without a call. Only the API's own `404 course_not_found` counts as a miss (`lib/course-miss.ts`, also used by `lookupCourse`); if the API is down, or answers anything else (a routing 404 from a wrong `API_URL`, a 422, a non-JSON body), the proxy logs it and lets the request through, so the page answers 5xx and the CDN never caches a false 404. Next runs the proxy again on the rewrite target, so the first run marks the request with a per-process secret the second run checks (a client can't forge it). `/course-not-found` itself, requested directly, is a 404. The page's own `notFound()` stays as a safety net for a course that disappears between the two calls. An answer with status 404 takes its tab title from the nearest `not-found.tsx`, never from `page.tsx`: that is why `course-not-found/not-found.tsx` hands on the page's own `generateMetadata`.
- **v1 URLs.** `/course/<id>` is case-insensitive (308 to upper case); `/course/xxxxx` and `/random` redirect to a random course; `/browse?…` is a 301 to `/search?…` through the mapping table in `lib/v1-redirects.ts` (v1 keeps filters as `<value>=<category>`; unmappable ones are listed in the file and dropped); `/recommender` and the later `/discover` are a 301 to `/search`; `/faq` is a page. All of them keep the `/da` prefix.
- **Rendering.** Every page renders per request (`dynamic = "force-dynamic"` in the root layout, `cache: "no-store"` in `lib/api/client.ts`). The CDN is the only page cache (02-architecture §4.6). `cacheComponents` is off: with it on, `force-dynamic` is a build error, and a `notFound()` inside a streamed boundary would return 200.
- **API client.** `just gen-client` writes `web/lib/api/schema.d.ts` from `web/openapi.json` (never edit it by hand). `lib/api/client.ts` is a thin `openapi-fetch` wrapper that reads `API_URL` (default `http://localhost:8000`). If the API answers 503 or can't be reached, the error propagates to the route's `error.tsx`. The response is a 500 with `Cache-Control: no-store`, so the CDN never caches an outage, and the boundary shows a calm "not available right now" state. Next renders error boundaries in the browser, so without JS that page is blank. `lookupCourse` is a per-request `cache()`d lookup shared by the page and its metadata. There is no `loading.tsx`: its Suspense boundary would start streaming before `notFound()` or an error, and turn real 404s and 5xxs into 200s.
- **Security headers.** `next.config.ts` sends `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` and `Permissions-Policy`, without `X-Powered-By`.
- **AGT-13.** `tests/api-paths.test.mjs` fails if web code calls an API path that is neither in `openapi.json` nor on its allow-list (only `/v1/tools` today; add a §5.3 endpoint in the PR that first calls it).
- **CSP** ([ADR-002](../decisions/002-content-security-policy.md)). `proxy.ts` sets it per page (the `/da` prefix is stripped first, so `/da/course/*` is cached too): a per-request nonce with `'strict-dynamic'` on uncached pages, `'unsafe-inline'` scripts on CDN-cached ones (`/course/*`, `/templates/*`, `/p/*`), because Next's inline RSC payload scripts can't be hashed and a cached nonce isn't secret. No other origins, no eval, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'` everywhere. A route added to the CDN cache rule must be added to `CDN_CACHED` too.
- **`SITE_URL`.** Absolute URLs (`og:image`, canonical links, the MCP URL on `/connect`) use it. Set it as a Docker build arg (`web/Dockerfile`, default `http://localhost:3000`).
