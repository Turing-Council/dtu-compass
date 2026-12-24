# Code handoff: building the new design (23 Dec 2026)

> **Built** (24 December 2026) on the branch `feat/frontend-rework`. These notes are the plan it was built from. Where they and
> the code differ, the code and its `docs/design/README.md` are right.

For whoever writes the new frontend, person or AI agent. Line numbers are from commit `9bb0a43`; web paths are under `web/`.
Read `AGENTS.md`, `web/AGENTS.md` (this Next.js differs from older ones) and the requirement IDs you touch first.

## 1. Start here

| Source | What it answers |
|---|---|
| Figma file, page Start here | What is on which page, and in which order to read it |
| Figma file, pages Find courses, Course page, Compare and saved, Planner, Info pages, Account and assistant | What each screen looks like, desktop and phone. The note above a screen says what a press does and what is saved |
| Figma file, pages Components and Foundations | The parts, their properties, colours, sizes, motion |
| Figma file, page App icons and share images | Every icon and share image, with sizes and rules |
| Figma file, page Danish and small screens | The longest words, 320 px and 1024 px wide |
| Figma file, page Dark | The main screens in the dark theme |
| Figma file, page Click through | The main paths to press and try, on a computer and on a phone. Copies: if one differs from its own page, the page is right |
| [`2026-12-23-figma-map.md`](2026-12-23-figma-map.md) | The layer number and address of every screen, a file name for every part |
| [`2026-12-23-compass-tokens.css`](2026-12-23-compass-tokens.css) | Colours, sizes, text sizes, shadows, old names |
| [`2026-12-23-danish-words.json`](2026-12-23-danish-words.json) | The Danish words on the screens, for `lib/i18n.ts`. An AI wrote them |
| This file | What the others do not say |

Every screen note starts with when it ships: **Launch**, **Launch if there is time** or **After launch**.

How to read a Figma part:

- A variant is a prop (`Kind=Primary` is `kind="primary"`).
- A text property is a string prop.
- "Show …" is a boolean, or simply a missing value.
- A slot is `children`.
- The description names the file. "new" means the file does not exist yet.
- `Device` is mostly CSS (breakpoints), not a prop. `State=Hover|Focus` is CSS too.

The numbers and courses on screens are examples. Real values come from the API.

Where Figma and this file disagree:

- **Calendar file.** Do not write one in the web code. The tool `export_plan` makes it
  (`backend/dtuca/tools/export.py`), so agents can do the same (`AGT-13`).
- **Shared plan.** The address is `/plan/import#v1…`: it opens the view-only page. Pasted text or a file opens the preview.
- **Example on the first visit.** It is today's `lib/example-plan.json` (9 courses, 60 ECTS).
- **Exam length.** "4 hours" stands only inside DTU's own exam text. `get_courses` has no field for it
  (`backend/dtuca/tools/courses.py:421-422` has exam forms and slot only), so do not build one.

## 2. What stays

The view changes. The logic does not.

| File | Gives the new view |
|---|---|
| `lib/plan.ts` | Local plans (5, 50 versions each), terms, statuses, undo, redo, restore, plan links, saving to an account |
| `lib/compare.ts` | At most 4 codes, reading `?c=` (`readCodes`), the compare bar's list |
| `lib/discover.ts`, `lib/explore.ts` | Basket, what typed words turn into (`applyIntent`), why a course is listed (`whyLine`) |
| `lib/search-params.ts` | The whole `/search` state in the address: filters, sorts, links without one filter |
| `lib/format.ts`, `lib/grades.ts` | Numbers, ECTS, terms, schedule slots, grade shares, plurals |
| `lib/programme.ts` | Degree requirements and progress |
| `lib/report.ts` | Problem report: kinds, 4,096 byte limit, clean-up. The counter on the form counts bytes too (`noteBytes`) |
| `lib/thresholds.ts` | "Small sample", "few answers" limits (read with `getThresholds`, `lib/api/client.ts:110`) |
| `lib/course-miss.ts`, `lib/onboarding.ts` | Missing course page; first-steps state |
| `lib/i18n.ts`, `lib/i18n-server.ts`, `lib/seo.ts` | Texts in English and Danish, page metadata |
| `lib/api/client.ts` | Server-side API calls. `schema.d.ts` is generated (`just gen-client`) |

Server actions, three files:

- `app/(site)/plan/actions.ts`: `checkPlan`, `courseInfo`, `findCourses`, `planLink`, `templates`, `templatePlan`,
  `parsePaste`, `fillTerm`. Grades are stripped before anything is sent.
- `app/(search)/search/actions.tsx`: `interpret`, and `personalRows`, which returns markup. Rewrite or remove the second.
- `app/(site)/course/[code]/report-actions.ts`: `reportIssue`.

Signed-in features also call `/api/v1/*` from the browser (planner, account, approvals, assistant). Keep that path.

Logic that now sits next to the view. Move it to `lib/` **before** rewriting the view:

- `app/(site)/plan/shared.ts`: `summary`, `itemShares`, `issueText`, `termName` (keep); `BTN`, `FIELD`, `HATCH` (styles, go).
- `app/(site)/plan/board-drag.ts`: dragging.
- `planner.tsx` (1510 lines) and `board.tsx` (1336): state, saving and checking are inside them. Split into
  `components/plan/*`, first without changing the look.
- `TRAY_KEY = "compare"` (`app/(search)/search/explore-island-body.tsx:13`).

## 3. What changes, file by file

**Tokens.** Copy the token file to `app/tokens.css` and import it in `app/globals.css` after line 4.

A text size may not share its name with a colour: Tailwind then builds only the colour. So the size of a card title is
`text-card-title` (not `text-card`) and the size inside a field is `text-control` and `text-control-lg` (not `text-input`).

**`app/globals.css`**

- Delete: the colour block (lines 47-155), `@theme inline` (187-267), `@theme` (270-296), `label-mono` (299-306) and the
  `--tc-*` values (lines 35-42).
- Keep: the reduced motion rule, `hit-pad`, `edge-fade`, `.scheme-dark`, the `dark` variant and `[data-theme]`.
- Change: `:focus-visible` (lines 322-328) to a 2px outline, offset 2px, no shadow. `::selection` (350-353) and the
  skeleton shimmer (385) use `--tc-*`.

**Both themes at launch** (`UX-03`, part 11). Every colour in the token file is `light-dark(…)`, so most of it is there today:

- `color-scheme: light dark` on `:root` (line 32), `[data-theme]` (line 160) and the `dark` variant (lines 20-29) stay.
- System, Light or Dark is chosen in the person menu and, on a phone, in the site menu (row Theme). No button in the header any
  more. It is saved under `theme`, as today.
- `themeColor` gets two entries, `#FFFFFF` and `#1E1A1B`, each with its `media`. The theme script writes the chosen one into both.
- The token tests check every pair in both themes. Look at every page in both before it goes live.
- A shadow does not show on a dark page. So everything that floats has a `border-float` line, which is stronger in the dark theme:
  menus, panels, info boxes, the compare bar, the assistant, windows and drawers all around, a sheet from below only on top.
- "All filters" is a normal white button like the filters beside it. In black it was louder than Search, most of all in the dark theme.
- What is still open in the ring of a plan is the colour of its part at 30 %, in both themes.
- A disabled main or black button is a `muted` box with `muted-foreground` words. Not see-through: that was hard to read.
- The mark of a problem in a toast is `bad-on-inverse`. The footer has a 1px `border` line on top.

**`app/layout.tsx`**

- Lines 2 and 12-22: Inter (`--font-inter`) and Outfit (`--font-outfit`) in place of Poppins. JetBrains Mono stays, but only
  for code text: addresses, commands, formulas and tokens (part 4). Do it in the same change as the tokens.
- Line 42: `themeColor` is `#030F4F` today and becomes two entries (see above). Line 61: the skip link uses `scheme-dark`.
- Page titles stay as they are (`CRS-12`): the tab says "02451 Introduction to Machine Learning: grades and evaluations · DTU
  Compass", a link preview only "02451 Introduction to Machine Learning".

**`app/motion.css`** and the motion rules in `globals.css`: durations become 120, 180 and 260 ms
(`--duration-fast/base/slow`); today they run from 150 to 400 ms. No overshoot: see `confirm-pulse`, `liquid-squash`,
`knob-on`, `knob-off` and `glide-stretch` (lines 361-399).

**`lib/utils.ts:8-10`**: add `title`, `section`, `card-title`, `number`, `number-sm`, `course`, `control`, `control-lg`,
`button`, `detail`, `small`, `tiny`, `code` to `cn`. Keep the old ones until their last use is gone.

**`tests/tokens.test.mjs`**

- Read `app/tokens.css` as well (line 8). Follow `var()` aliases (line 11 reads only `light-dark(hex, hex)`).
- Allow hyphens in size names (line 118).
- Remove "three different chart colours" (line 90; `chart-bar` is now `chart-pass`), the navy focus ring test (line 109)
  and the two `--border-strong` / `--input` tests (lines 125-136): the new colours are opaque and `--border-strong` is no
  longer a control edge.
- New pair list (text on surface, minimum contrast):

| Text or mark | On | Min |
|---|---|---|
| `foreground` | `background`, `card`, `muted`, `accent`, `bad-surface` | 7 |
| `muted-foreground` | the same five | 4.5 |
| `secondary-foreground` | `muted` | 4.5 |
| `primary-foreground` | `primary`, `primary-hover`, `bad` | 4.5 |
| `inverse-foreground`, `good-on-inverse` | `inverse` | 4.5 |
| `bad-on-inverse` | `inverse`, `primary-foreground` | 3 |
| `footer-foreground` / `footer-strong` / `footer-accent` | `footer` | 4.5 / 7 / 3 |
| `link` | `background`, `card`, `muted`, `accent`, `bad-surface` | 4.5 |
| `good-text` | `good-surface`, `card`, `background` | 4.5 |
| `bad-text` | `bad-surface`, `card`, `background` | 4.5 |
| `check-text` | `check-surface`, `card` | 4.5 |
| `input`, `primary`, `ring` | `card`, `background` | 3 |
| `good`, `chart-fail`, `chart-normal` | `card` | 3 |
| `bad` | `card`, `bad-surface` | 3 |
| `cat-programme`, `cat-foundation`, `cat-elective`, `cat-thesis` | `card`, `muted` | 3 |

**Other tests.** `tests/programme.test.mjs:130` reads `globals.css`; lines 153-168 list the only files that may hold
`--cat-`. Update both, and add `app/tokens.css`. The browser tests in `e2e/` follow the pages they test.

**Brand files**

| File | Change |
|---|---|
| `public/site.webmanifest` | `theme_color` and `background_color`: `#FFFFFF` |
| `app/layout.tsx` | `themeColor`: `#FFFFFF` and `#1E1A1B`, each with its `media`; the theme script writes the chosen one into both |
| `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`, `public/icon-*.png` | new icons on a white ground. Up to 32 px the small mark without the ring marks |
| `app/opengraph-image.png` | new share image |
| `app/(site)/course/[code]/opengraph-image.tsx` | `NAVY`, `LAVENDER`, font (lines 15-16). Needs Outfit SemiBold, Outfit Light and Inter SemiBold as files |
| `components/compass-mark.tsx`, `public/brand/*.svg` | navy inside. `tests/brand-mark.test.mjs` wants the mark equal to `assets/brand/` |

All icons and share images are drawn, with sizes and rules, on the Figma page App icons and share images.

**`app/(search)/search/page.tsx`**: `PAGE_SIZE` (line 36) becomes 24, so rows of two and three are always full. "Show 24 more" adds
the courses below; it stays a normal link with the cursor, so it works without JavaScript. The page never loads more by itself.

**Files that go at the end** (check imports again first)

| File | Used by today |
|---|---|
| `components/grade-terrain-{island,live,view}.tsx`, `lib/terrain.ts`, `tests/terrain.test.mjs` | home page |
| `app/(site)/course/[code]/prereq-graph.tsx` | `course-page.tsx` |
| `components/motion/magnetic.tsx` | home, planner, styleguide |
| `components/motion/liquid-icon.tsx`, `liquid-toggle.tsx` | `search/rows.tsx`, styleguide |
| `components/footer-strip.tsx` | `site-footer.tsx` |
| `components/tour*.tsx`, `lib/tour.ts`, `data-tour` attributes | the tour comes back later, made again |

These stay:

- `components/motion/hold-button.tsx`: approvals and account use it.
- `components/programme-ring.tsx`: the donut stays, in colour (part 11). Solid is passed, hatched is planned. It takes the new
  `cat-*` colours.
- `components/mcp-banner.tsx`: the bar under the header keeps today's look, with the row of logos that lift one by one, the round
  link and the cross. Only colours and fonts change. It stands on Home only (today it is on every page).

## 4. Old names to new names

"Uses / files" counts `app/`, `components/` and `lib/` today. The old names keep working until the last use is gone.

| Old | New | Uses / files |
|---|---|---|
| `glass`, `glass-hover` | `card` (hover: the press tint `accent`) | 91 / 32 |
| `surface-raised` | `card` | 3 / 2 |
| `border-hover` | `border-strong` | 8 / 8 |
| `border-strong` on a control edge | `input` | 34 / 23 (all uses) |
| `success` | `good` (now blue) | 8 / 5 |
| `warning` | `check` (now yellow) | 15 / 8 |
| `error`, `destructive` | `bad` (orange) | 18 / 7 |
| `chart-bar` | `chart-pass` | 8 / 6 |
| `shadow-sm`, `-md`, `-lg`, `-float` | `shadow-low`, `-mid`, `-high`, `-high` | 13 / 12 |
| `text-h1` | `text-title` | 14 / 11 |
| `text-h2` | `text-section` | 26 / 16 |
| `text-caption` | `text-small` | 239 / 49 |
| `text-label` | `text-tiny` | 22 / 13 |
| `label-mono` | `text-tiny` or `text-small`, in Inter, no capitals | 132 / 34 |
| `font-mono` | `font-mono` with `text-code` for code text: `/connect`, How it's calculated, the link field in the planner, a new token, the styleguide. Everything else (hours, course codes, numbers, key hints) is Inter | 42 / 19 |
| `rounded-full` on buttons, fields, tags | `rounded-md` (circles stay round, and so does the link in the AI bar) | 71 / 35 (all uses) |
| `accent-hcai/mmc/as/cse` | none: no colour per study line | 17 / 6 |
| `glow` | `ring` | 2 / 1 |
| `terrain-*` | gone with the terrain | 4 / 2 |

Same name, new meaning. Check each use:

- `primary`: navy, now DTU red. It means "press" and "you are here", never bad news.
- `accent`: now a red press tint.
- `border-strong`: now for empty places and joining lines only.
- `text-body`: 16px becomes 15px.

## 5. How to write the parts

- One file per Figma part, named as its description says.
- `components/ui/`: plain controls. `components/`: course things. `components/<area>/`: one area (`plan`, `compare`,
  `course`, `home`).
- Props named like in Figma. One part per thing: if two screens need it, neither gets its own copy.
- No texts inside parts. They come from `lib/i18n.ts`, both languages; `da` must have the shape of `en`.
- Icons: the name in Figma is the name in `lucide-react`, which the project already has. 24 px box, stroke 1.75.
  `bookmark-filled` is `bookmark` with a fill. Seven are our own drawings: `star-filled`, `triangle-up`, `triangle-down`, `bang`,
  and `bars-1` to `bars-3` for the workload. Copy them as SVG from the page Components into `components/icons.tsx`, new.
- Server components by default. A part is a client component only if there is a press. Today's pattern: a small
  `*-island.tsx` loads the heavy `*-island-body.tsx` later, and gets its strings as props. No client file imports the
  dictionary.
- One function in `lib/` for each number or word: Light / Normal / Heavy, Low / High, "Small sample", ECTS, dates. Today
  the workload word is worked out in three places (`components/course-card.tsx:84`, `course-page.tsx:543`,
  `course-glance.tsx:46`).
- "Small sample" (under 30 answers) replaces the level word everywhere, always as the grey tag. Only a card on a phone leaves out a
  workload with a small sample: it has no count beside it, and next to the average nobody can tell what "Small sample" belongs to.
- A rating with under 5 answers shows no number: "Too few to say", as with grades.
- A pass or fail course has the word High, Low or Small sample beside its pass rate, in lists too, where other courses have it beside
  the average. On a phone its pass rate is as big as an average.
- "Absent" is the one word for people who signed up and got no grade: they did not come, were sick or were not approved for the exam. Not
  "no-show". How it's calculated explains it once.
- The two filters are called "Term" and "Day and time" everywhere: button, menu, panel.
- A season has a small letter inside a sentence ("Move 02561 to autumn 2028"), a capital only at the start of a line or a title. In
  Danish it is always small.
- A single figure at the end of a title stays with the word before it ("Algorithms and Data Structures 1").
- An icon button that stays pressed (Save, Compare) has `aria-pressed`, and its name stays the same. The two buttons with
  words on the desktop course page change their words (Saved, In compare) and have no `aria-pressed`.
- `Sample` on Grade bars, Grade chart, Split bar and Answer row is only for our screens. In code these parts take numbers.
- Sheets on phones and tablets: at most 90% of the height and 640 px wide. The content scrolls, the head and the foot stay.
- A toast on desktop stands at the bottom right, in line with the content and 24 px above the edge of the window, or 16 px
  above the compare bar. On a phone it stands 16 px from both sides and 16 px above the tab bar, the bottom button or the
  compare bar. Long text wraps.
- Failed grade bars are hollow, passed ones solid. The words Failed and Passed stand below in the same seven columns (two and
  five) and may wrap.
- Grade bars take their height from `grade_counts`; the highest bar is always as high as the chart. The number beside the
  average ("4,845 grades") counts the grades −3 to 12 only, not the absent ones. Same on share images.
- A name that does not fit on the ring of the compass is left out. Its number stays.
- Loading, empty and error are states of the same part, at the same size. `null` is missing, never zero (`CAT-11`).
- Text from DTU or people is in `*_untrusted` or cleaned HTML. Show it as text or through `components/safe-html.tsx`.
- Build pop-ups on `@base-ui/react`, already in the project.
- First-load JS stays under 200 KB per page (`scripts/check-bundle.mjs`, `PERF-03`).

### Widths

| Width | Layout |
|---|---|
| 320 to 767 px | Phone |
| 768 to 1023 px | Phone, with two columns of course cards and 32 px of space on each side |
| 1024 to 1279 px | Desktop, 32 px of space on each side |
| from 1280 px | Desktop as drawn, content 1280 px wide |

- Text sizes, the header and the space in cards change once, at 1024 px. So `md:` is only for the side space and the second
  column of cards, `lg:` for everything else. Buttons and fields get smaller from 1024 px, and only with a mouse.
- Nothing is dropped on a small screen. A row that does not fit wraps.
- A heading never breaks inside a word. What stands to the right of it gives way first: the short tag ("Heavy"), then the
  next line.
- The four number tiles: `grid-template-columns: repeat(auto-fit, minmax(150px, 1fr))`. One column at 320 px.
- Course cards: three in a row from 940 px of space, two from 600 px. On the home page four from 1200 px, three from 900 px.
- Between 1024 and 1279 px: the filters stay 304 px wide beside two cards. The course page is a main column and 296 px at the
  side. Semesters stand two by two. The bar of an answer is 120 to 230 px wide and the question gets the rest. On Compare the
  first column is 200 px and four courses get 190 px each.
- Charts fill their card and share the width between their bars or terms.
- Search field below 360 px: the short words "Find a course" (Danish "Find et kursus").
- More than four semesters: the row of semesters scrolls sideways inside its box, never the page.

### Danish

- Texts are longer, so every fixed width has to hold the Danish word. The Figma page Danish and small screens shows the
  hardest cases.
- Numbers: `1.761`, `5,3`, `74 %`. "gns." for "average" on the phone. Course names and DTU's own texts come from the API in
  Danish. Study lines keep their English names.
- The words are in [`2026-12-23-danish-words.json`](2026-12-23-danish-words.json), grouped by page. An AI wrote them. Someone who
  speaks Danish has to read them before launch. A name with a place in brackets ("Saved (header, tab bar and footer)") means
  that Danish needs another word there: "Gemte" for the page, "Gemt" for "your plan is saved".

## 6. Browser storage and new addresses

| Key | Holds | Where |
|---|---|---|
| `plans`, `plans-backup`, `plans-deleted` | local plans | `lib/plan.ts:31-33` |
| `plan-courses` | course titles and slots, for reading offline | `app/(site)/plan/planner.tsx:61` |
| `compare` | codes in the compare bar | `explore-island-body.tsx:13` |
| `discover` | basket | `lib/explore.ts:37` |
| `theme`, `mcp-banner` | theme, closed AI bar | `components/theme-script.ts:4-5` |
| `locale` | language | `components/locale-switch.tsx:24` |
| `setup-dismissed`, `setup-reviewed` | setup checklist | `lib/onboarding.ts:5-6` |
| `tour`, `tour-step` | tour | `lib/tour.ts:5-6` |
| new | saved courses (`lib/saved.ts`) | |
| new | last searches | |
| `taken-before` (new) | courses the student says they have taken | |

Do not rename old keys: people's data is in them. Name every key on the privacy page.

- `plans-deleted` goes. Deleting a plan writes a hidden copy to it today (`planner.tsx:421`, `799`), but the page says "gone for
  good". Stop writing it, and empty it once when the planner opens.
- `plans-backup` stays: it keeps a plan that this version of the site can't read. The privacy page says so.

| Address | Note |
|---|---|
| `/saved` | New. Last saved first; the order is in the address. A stopped course stays and opens its last year |
| `/course/{code}/evaluations`, `/prerequisites`, `/official` | New. **`proxy.ts:105-113` reads the part after the code as a year and answers 404.** Change it and test it |
| `/plan?view=timetable&term=autumn-2026`, `/plan?term=…` | New |
| `/compare?c=…&differs=1` | `differs` is new |
| `/connect?client=claude` | New: the picker does not read the address today |
| `/plans`, `/connect?access=plans`, `/privacy#your-account` | For people who are signed in |
| `/s/{slug}`, `/p/{slug}` | Not built. A plan from an account is shared with the same link as any other plan (part 11) |

Old links keep working: `/random` and `/course/xxxxx` (`SRCH-10`), `/discover` and `/recommender` (`next.config.ts`), and in
`/search` the keys `xslot`, `xday` (`lib/search-params.ts:13-14`), `like`, `not`, `add` and the sorts `code`, `title`,
`fail_pct`, `ects`, even without a control for them.

`get_courses` takes at most 100 codes, so the saved list needs a cap or several calls.

## 7. Backend work, and web work the API already allows

Backend work. Written on the code branch, with tests, and live together with the new pages. Two rows are still open and say so. The words
"today" in the table mean the site before this work:

| The design needs | Requirement | Until it is there |
|---|---|---|
| A thesis in a plan: start term and ECTS (30, 32.5 or 35), on every path a plan is stored or sent. `domain/curriculum.py` does not place it (module text, point 6). Wanted before launch | `PLAN-13`, `CAT-16` | No "Add master's thesis". Show the required ECTS |
| The limits for Light / Heavy and Low / High and the "usual" value (table below), as a new field `metric_limits` of `get_dataset_info`, and one function in `domain/` that gives the word | `CRS-02` | Show the number without a word |
| "In short" on Compare, by the rule below | `PLAN-11` | Leave the block out |
| Equal matches in a search: the course with the most students first. Today the lower course number wins (`catalogue/search.py:537`, `598`) | `SRCH-06` | The lower number stays first |
| Three-week courses in the calendar file, if wanted. **Open** | `PLAN-08` | Say that only autumn and spring weekly teaching is in the file |
| One limit for "light workload": 3.1, on the number as shown, for the card, the filter and the search. Today a search sets `workload_max` 3.0 (`domain/intent.py`) | `SRCH-02` | The filter and the card disagree for some courses |
| Danish "i foråret" and "i efteråret" in a search. `domain/intent.py` reads only "forår" and "efterår" | `SRCH-01` | The season stays a search word |
| Course codes in front of a prerequisite text become a group too. Today a sentence with a comma and "or" gives none (`_parse_sentence`, `domain/prereqs.py:97`), so 02451 and 02561 have no groups. Keep the pieces in DTU's order | `CAT-09` | DTU's text, with its codes as links |
| Filters compare the number the page shows. Today they compare the raw one (`catalogue/search.py:472-476`): 3.12 shows as 3.1 and is missing under "At most 3.1" | `SRCH-02` | Some courses are missing at the edge of a filter |
| `make_plan_link` takes two choices, both off at first: passed and failed, and grades. Without the first every course in the link is "planned". Old links keep working | `SHR-01` | No switch in Share, and the status leaves the link |
| A copy of someone else's plan starts as "planned" everywhere, without grades. Moving your own plan to another browser keeps both | `SHR-03` | Whoever copies a plan gets the owner's "passed" |
| Similar courses name a course once, not once per version (62533 and 62T22 have the same title). The one most students take stays | `REC-02` | Two rows with the same name |
| The words of `domain/formulas.py` ("marked with a dot", "Overworked") changed to the words on How it's calculated, in both languages | `CRS-12` | The page and the tool say different things |
| **Open.** A problem report that is deleted also leaves the Discord chat. `purge_feedback` deletes only our own record | `FDB-04` | The privacy page says that the message in the chat stays |

The words, on the number **as the page shows it** (decided from the data of all 1,761 courses, part 11):

| Number | Low / Light | High / Heavy | Usual at DTU |
|---|---|---|---|
| Average grade | 6.9 or lower | 9.3 or higher | 8.3 |
| Pass rate | 85% or lower | 98% or higher | 94% |
| Rating | 3.5 or lower | 4.2 or higher | 3.9 |
| Workload | 3.1 or lower | 3.7 or higher | 3.4 |

- "Low and Light are about the lowest quarter of DTU courses, High and Heavy about the highest quarter." "Usual" is the course in
  the middle: half of the courses are above it and half below.
- One set for every level. At least 30 grades (average, pass rate: all grades of the course, not students per term) or 30 answers
  (rating, workload). Below that it says "Small sample".
- Heavy means time, not difficulty. A hard course can have a normal workload, so the word for the grades always stands next to it.
- Round first, then compare. Python's `round(3.15, 1)` gives 3.1 and the page shows 3.2: use `Decimal` with `ROUND_HALF_UP`. On the
  web `toFixed(1)` has the same fault (`board.tsx:446`), `lib/format.ts` is right.
- They are fixed values in `domain/metrics.py`. Look at them once a year, after the summer evaluations. Do not build them into the
  web code.

The rule for "In short" (it belongs in `domain/`, so that an assistant gets the same sentence): grades first, then workload,
then pass rate, then when the courses are taught. Two sentences at most. "About the same" is less than 0.5 between two
averages, less than 0.3 in workload, less than 5 points in pass rate. A small sample is never used: if one course on the page has
no number or a small sample, "In short" says nothing about that number, because a sentence must be true for every course beside it.

Web work only (the API has it):

- More filters: `study_lines`, `aids`, `examiners`, `durations` (`SRCH-02`; add to `FILTERS`).
- Sliders: `pass_pct_min`, `avg_grade_min` / `avg_grade_max`. One handle for workload, pass rate and rating; two for grade
  and ECTS.
- Sort "Most taken": `students_per_term`, not in `SORTS` today.
- Calendar: `export_plan` is not in `lib/api/client.ts`. It takes autumn and spring only, skips three-week courses, and
  knows dates from autumn 2026 to spring 2029.
- One date per source in the footer: `data_as_of` has `info`, `grades`, `evals` (`CAT-12`).
- Similar courses: the same call as today, `recommend_courses` with `basket_codes: [code]` and `limit: 5` (`course-page.tsx:71`).
  The page shows the first four. "More like this" (`/search?like=…`) shows the same list, longer, in the same order.
- "Fits my week" when you add a course: `search_courses` with `fits_terms` for this one semester, and the plan as it is.
  "Fits my plan" is the same filter on `/search` and a line on Compare. Both come after launch (`SRCH-04`): on Compare leave the
  line out until then.
- ECTS warnings: one row for all semesters. Missing-prerequisite hints: one row per course, four rows, then "Show all".
  "I've taken them" writes `taken-before`.

A new thing the user can do needs a registry tool or a place on the web-only list (`AGT-13`, 02-architecture §5.3).

### Courses like these (the basket)

Built today (`REC-01` to `REC-08`) and it stays, in the new look. The address is the same: `/search?like=02451&like=02456&not=02477`.

- **It starts** in the "…" menu of a course: "More like this", and on a list also "Not this". Also from "Similar courses" on the
  course page and with "Find courses like these" on Saved (the 20 courses saved last).
- **Heading:** "More like 02451", "More like 02451 and 02456", "More like these 3 courses". Beside it "Closest courses first" in
  place of the sort button.
- **Under it** one chip per course ("Like 02451", "Not 02477"), each with a cross, then "Add a course" and "Clear". At most 20 courses.
  "Add a course" opens the search window in its second mode: rows with a plus, "On the list" for courses that are there, a press adds
  the course and closes the window.
- **Words in the search field** count for half, the courses for the other half (`REC-01`). Filters work as in every search.
- **Why a course is there** (`REC-04`): "Most like 02456". Only with two or more courses, and only when one is clearly nearer: its
  `similarity` in `breakdown` is at least 0.01 above the next. Otherwise no line. No percentages: the shares are always about half and
  half, also for very different courses (02451 with 42101: 51 and 49). Words do not count here, they always score lower.
- **Two versions of one course** (62533 and 62T22): the server keeps the one most students take.
- **Prerequisites** (`REC-05`): "With these courses you meet the prerequisites of 7 others", "Show them" opens the list in place,
  "Hide them" closes it. Each row says which course it needs.
- **Not this** hides this one course, nothing like it, and says so ("02477 is hidden from this list", Undo). Below the list: "2
  courses hidden", "Show them". Ask the server for as many more as are hidden, so the list does not get shorter.
- **Weak match:** "None of these is a close match. Add a course you liked, or use other words." **Left out:** "02999 is left out: it
  has no description." **Not available:** "We can't find similar courses right now. Try again in a moment."
- The search window lists it under the last searches ("More like 02451 and 02456"), so it is never lost (`REC-07`).

### Sorting

One menu, one name per direction. "Reverse the order" is the last row (`SRCH-06`). The button shows the name of what is on.

| Key | First press | Reversed |
|---|---|---|
| `students_per_term` | Most taken | Least taken |
| `relevance` (only with words) | Best match | |
| `avg_grade` | Highest average | Lowest average |
| `fail_pct` | Lowest fail rate | Highest fail rate |
| `rating` | Best rated | Lowest rated |
| `workload` | Lightest workload | Heaviest workload |
| `best_value` (good rating for little work) | Best value | |
| `ects` | Fewest ECTS | Most ECTS |
| `title` | Title, A to Z | Title, Z to A |
| `code` | Course code | Course code, last first |

### Plan checks: from the server's code to the row on the page

`validate_plan` sends one issue per finding. The page groups them and words them from the facts (`codes`, `term`,
`missing_any_of`, `ects`, `target`), never from `message`. The Figma screen "Every check, in words" (page Planner) shows each
row. At most four rows, then "Show all".

| `code` | Server | On the page | Row | Fix |
|---|---|---|---|---|
| `schedule_clash` | error | Problem | Two courses at the same time in autumn 2027 | Move, Remove |
| `schedule_clash`, both three-week courses | error | Problem | Two courses in January 2028 | Move, Remove |
| `schedule_clash` with three or more `codes` | error | Problem | These three courses can't fit together in autumn 2027 | Move, Remove |
| `exam_clash` | error | Problem | Two exams at the same time in autumn 2027 | Move, Remove |
| `mandatory_prereq_missing` | error | Problem | 28412 needs 28311 first | Add the course, or Move |
| `point_lock_overlap` | error | Problem | 02451 and 02452 overlap | Remove |
| `unknown_course` | error | Problem | We don't know the code 02999 | Remove |
| `not_offered` | warning | Warning | 02582 is not offered in autumn 2027 | Move |
| `ects_off_target`, too few | warning | Warning, one row for all semesters | 3 semesters have fewer than 30 ECTS | Add courses |
| `ects_off_target`, too many | warning | Warning, one row for all semesters | 1 semester has more than 30 ECTS | Move a course |
| `duplicate_course` | warning | Warning | 02456 is in your plan twice | Remove |
| `beng_not_allowed` | warning | Warning | 62533 does not count in your plan | Remove |
| `bsc_elective_cap` | warning | Warning | 02465 does not count as an elective | Remove |
| `thesis_too_early` | warning | Warning | Your thesis starts early | Move thesis |
| `recommended_prereq_missing` | warning | **Tip**, one row per course | 02282 builds on two courses | I've taken them |
| `schedule_unknown` | info | Tip | 41882 has no published time | Open on kurser.dtu.dk |
| `ects_unknown` | info | Tip | 41E16 has no published ECTS | Open on kurser.dtu.dk |

`thesis_too_early` is about the thesis, not about a course (`item_id` is null): `ects` is what is still open besides the thesis, `target`
is 15, `term` its semester. The text says "17.5 ECTS of other courses are still open when it starts. At most 15 may be. You can ask DTU
for an exemption." The page makes this fix itself: it opens the thesis to choose another semester.

The other fixes are the server's `fix_ops`. Do not work out a check again in the web code (`OPS-02`). A fix button names the course:
"Move 02561 to autumn 2028".

While a check runs, the old rows stay. If the server does not answer (`planner.tsx:284-297`) they stay too, the box says "We
can't check your plan right now" with "Try again", and Plan checks has the state "Not checked".

Nothing in a plan changes by itself: a course stays "Taking it now" until the student says something else, also when the
teaching is over. A course added to a semester that is over starts as Passed.

### Without a connection

- Move, remove and status work. They save in this browser.
- The week marks a slot with two courses itself (`board.tsx:1086`). Everything else comes from the server and stays as it was
  at the last connection, with the time.
- Search, Share and Add to calendar need the connection. They are off and say why.

### What a shared plan holds

- The server makes the link (`planLink`, `actions.ts:165`) and checks a plan that is opened from one (`checkPlan`). It stores
  nothing. The part after `#` is not sent when the page opens.
- A link holds the courses and their semesters. Two switches in Share add more, both off at first (`SHR-01`): "Show which courses I
  passed or failed" and "Show my grades". Grades need the first one: switching grades on switches it on, switching it off takes
  the grades out. Before this change a link always held the status and never a grade.
- A switch makes a new link at once. A link that is already sent stays as it was, and Share says so.
- A shared plan without the status shows no status anywhere: no word on a course, the ring filled in one way (all solid), and no line
  "Solid: passed. Striped: planned."
- Whoever copies a plan starts with every course as "planned", also when the owner showed more. "This is my own plan" keeps the
  status and the grades, for moving a plan to another browser. It is there only when the link holds a status: without one, a copy is
  the same thing.
- Everywhere else grades are taken out twice, in the browser and on the web server (`actions.ts`), before a plan is sent. Only
  pasted text goes to the server as it is (`parsePaste`), and nothing is stored.
- A plan that is too big for a link: "This plan is too big for a link. Download it instead."
- A plan in an account makes the same link and Share looks the same: no page of its own, no gallery, no name of the owner, and
  nothing to stop, because the link holds the plan itself (ADR-017, drafted with the code).
- Because of that, **sharing needs no approval**. An assistant makes a link when the student asks for one, without grades unless the student
  asks for them, and nothing is published. The tool `set_sharing` can only close a plan that was opened before. What waits for a yes in
  Approvals is deleting a plan.
- After "Copy to my plans" the copy opens in My plan under the same name, with "Copied to your plans. Every course starts as planned." After
  "This is my own plan": "Added to your plans, with passed courses and grades."

## 8. Left out on purpose, or later

"Not decided" means: the design does not have it, and nobody has said yet whether it is dropped or comes later.

| Today | New design | Requirement it touches |
|---|---|---|
| Grade terrain on the home page | Replaced by the compass | ADR-012 |
| "Surprise me" on the home page | Not decided. Keep `/random` | `SRCH-10` |
| Personal rows on `/search` | Not decided | `REC-07` |
| Basket, "More like this", "Not this" | Stays, in the new look (part 7) | `REC-01` to `REC-08` |
| Sort by title, fail rate, ECTS | Stays, in the new look (part 7) | `SRCH-06` |
| Excluded slots and days | Not decided. Old links must work | `SRCH-02` |
| Prerequisite graph | Text and course codes instead | `CRS-07` asks for a graph |
| Exam slot row | Not decided | |
| Start from a template | Later | `SHR-05a` (P0) |
| Setup checklist | Not decided | |
| Progress bar in the plan head | Dropped before it was built: the donut stays | `PLAN-13` |
| Guided tour and video | After launch, made again | |
| "Ask about this course", assistant | Stays at launch, in the new look. Today on `/search`, the course page and `/plan`; new on `/plans` | `AGT-06` |
| Hold to delete a plan | A question window instead | ADR-015 |
| "Fits my plan" | After launch | `SRCH-04` (P0) |
| Sign-in, account, approvals, my plans | Stays at launch, in the new look | `ACC-03` |
| Theme button in the header | A row in the person menu and the phone menu, both themes at launch | `UX-03` |
| Fill this term | "Suggested" tab, if there is time | `PLAN-07` (P0) |
| Compare | If there is time | `PLAN-11` |

## 9. Touch, keyboard, screen reader

Every part keeps these (`UX-01`, `UX-02`):

- 44 px targets on phones and tablets. The tokens keep controls at 44 px unless there is a mouse. Use `hit-pad` where the
  drawing is smaller: links in Degree parts, "Done" in Check row, filter panel links, the back link in Page head, Question,
  Switch.
- Things fixed to the bottom (tab bar, bottom action, sheets) add `env(safe-area-inset-bottom)`.
- Works from 320 px with no sideways page scroll.
- Colour never works alone: a word, icon or pattern too. Failed grade bars are hollow (hatched today,
  `components/grade-distribution.tsx:119-120`).
- The grey pieces "absent", "Neutral" and "as expected" (`chart-absent`, `scale-3`) are paler than 3:1 on purpose. As strong as the
  pieces beside them, colour-blind people could not tell them apart. Their share stands beside the bar in words.
- The course page shows how many answers or grades a number is based on (`UX-05`). Cards and Compare show it where it is
  drawn. Fewer than 30: "Small sample" takes the place of the level word.
- Visible focus: 2px outline, offset 2px.
- Windows, sheets and menus: focus goes in, Esc and a click outside close, focus goes back to the button that opened it.
- Tabs and result lists move with arrow keys. ⌘K / Ctrl K opens search. Cmd Z undoes, Shift Cmd Z redoes, not while typing.
- What changes without a page load is announced: result count, "added, 2 of 4", "Copied", errors.
- A message stays 6 seconds, longer while the pointer or focus is on it.
- Loading shapes show only after 300 ms.
- A chart is read as one sentence with its numbers. A table has a header row. DTU text is marked with its language.
- Less motion asked for: nothing moves or shimmers.

## 10. Order of work

Each step is one or a few pull requests that can go live alone. Each takes its browser tests with it and runs
`just lint test` and `just build-web`.

1. Tokens, fonts, `cn`, token tests, `themeColor`, manifest. Changes the look of every page at once.
2. Plain parts in `components/ui/`, shown in the styleguide.
3. Header, footer, phone top bar and tab bar, search window, not-found and error pages.
4. Course card and row, `/search`, filters, the course menu, the compare bar.
5. Course page with four tabs and the `proxy.ts` change.
6. Home with the compass. Same rules as the terrain (ADR-012): not in first-load JS, a still server-drawn version first and
   under less motion, real data only, no `eval` or WebAssembly.
7. Saved courses, then Compare.
8. Planner: first move logic out and split the files with no visible change; then the board, the plan head and adding
   courses, progress and checks, sharing and the calendar file.
9. Sign-in, account, my plans, approvals and the assistant.
10. Info pages, with the new privacy text.
11. Remove old names and old files.

Sign-in, the account and the assistant work today and stay reachable during the whole rework: they get the new colours in step 1
and their drawn screens in step 9. Every step is checked in the light and in the dark theme.

## 11. Decisions

### Taken on 23 December 2026

| Question | Answer |
|---|---|
| Do Outfit, Inter and DTU red replace `DESIGN.md`? | Yes. ADR-016 is drafted with the code |
| New logo, the ring with the needle (#26) | Approved |
| Dark theme | At launch |
| Limits for Low / High and Light / Heavy | Worked out from the data: the lowest and the highest quarter of DTU courses (part 7) |
| Master's thesis in a plan | Before launch |
| Sign-in and the assistant at launch | They stay. The bar for AI assistants keeps today's look |
| Passed and failed in a shared link (`SHR-01`) | Only if the owner switches it on |
| Grades in a shared link | The owner may switch them on. Off at first |
| A public page or gallery for account plans | No, only the link |
| An assistant may say yes to its own request to share or delete (ADR-013) | Yes, as today. Requests to share are gone since a plan is only shared by its link; requests to delete stay |
| Problem reports stay in the council's Discord | Yes |
| Which compass on the home page | The Gimbal: a tilted dial held by two hinges, Figma page Compass variants |
| A progress bar in place of the donut | No. The donut stays, in colour |
| One plan page, or also My plans | My plans comes with the account |
| Two versions of one course in Similar courses | No, one is enough. "Versions of one course" is a feature to talk about |
| A requirement ID for Saved courses | No |
| Basket; sort by title, fail rate and ECTS | Now, with the launch |

### Still open

- Each "Not decided" row in part 8: dropped or later?
- Who checks the new privacy text and the answer to "Does it track me?". Today's texts say there are no cookies and nothing to sign
  in to (`lib/i18n.ts:1013`, `1058-1071`, and the Danish ones). The site has sign-in.
- Who checks the Danish sentences?
- Nothing was tried on a real phone. Who does it?
- Versions of one course (62533 and 62T22): show them as one line, as a group, or later?
- `CRS-07` asks for a graph of the prerequisites. The design has groups in rows with links, on a tab of their own. Change the
  requirement, or draw the graph?
- `CRS-02` asks for a percentile within the department or level. The words Low and High compare with all of DTU. Is that enough, or
  should a course also be compared with its department?
- The privacy page (Figma page Info pages) says only what the code shows. A person has to confirm: which service runs the assistant,
  how long it keeps a question and that it does not learn from it; how long logs and backups are kept; whether Cloudflare sets a
  cookie; what the sign-in service stores; that Sentry keeps reports for 90 days and no IP address; that no visitor statistics run at
  launch; who is responsible for the data.

### Needs a decision record

ADR-016 (drafted with the code) covers these. The new design disagrees with them:

- **`DESIGN.md`, ADR-011, ADR-012** (`DESIGN.md` is the design authority, dark is the reference theme): Poppins, and
  JetBrains Mono for more than code; white primary button and no brand-coloured primary; navy; study-line accents and the
  four-band footer strip; pill buttons and 16px cards (new: 8px and 12px); the course page as a grid of tiles (new: four
  tabs); "No data yet" tiles stay true, check the wording; the grade terrain on Home.
- **ADR-014** (DTU's four category colours in the ring): the ring stays, with the token colours. Electives are pink and the thesis is
  purple, because orange means heavy or bad and red means press.
- **ADR-015** (springs, magnetic button, liquid toggle, hold to confirm): the design has no bouncing, and a question window
  instead of holding to delete a plan.
- `docs/rebuild/03-ux-and-product.md` §6 asks for a system font and DTU red as accent only.
- Also update `docs/design/README.md` (colours, type) and `docs/design/ui-craft-guidelines.md`.

ADR-002 (content security policy) and ADR-010 (sign-in) still hold.
