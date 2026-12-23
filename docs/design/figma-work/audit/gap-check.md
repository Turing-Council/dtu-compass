# Gap check: what is missing before developers can start (23 Dec 2026)

Read: all 18 frames of page "Colour direction" (screenshots + layer tree), the three inventories, a few code greps, and read-only DTU Compass catalogue queries for the courses drawn.
Verdict: the file shows the happy path of six screens well. It is not buildable yet: no components, most launch pages and states absent, phone loses whole features, some drawn content has no data behind it.
"owner" = not in the written launch list, but the owner has asked for it. "?" = launch status unclear.

## 1. Pages and flows
| Missing thing | Where it comes from | Desktop / phone | When | Why a developer gets stuck |
|---|---|---|---|---|
| Phone: Timetable, Share, Add to calendar, Edit details | launch scope; desktop 57:3127, 57:4896 | phone | launch | 57:1020 / 57:1247 show none of them and no menu that could hold them |
| Phone: language switch, footer, About/FAQ/Privacy/method links, data date | launch "EN+DA", "phone everywhere" | phone | launch | No phone frame has a route to Danish or to any info page |
| Compare page: empty, 1, 2-4 courses, add/remove, over 4 | team 06/06b; /compare; PLAN-11 | both | owner | In nav on every page, "Compare" on course page; no table, columns or phone layout |
| Saved courses page with a list | team 12; header "Saved 3"; phone tab | both | launch | Only a small empty card (57:6805). No list, sort, remove, or page frame |
| Share popover, read-only shared view, "copy to my plans", import preview | team Share/Shared view; /plan/import; ACC-01 | both | launch | "Share" button leads nowhere; link size limit, "grades never included" and failures undrawn |
| Command palette / header search open (⌘K) | SRCH-11; team 03/03b | both | launch | Only the home hero dropdown exists; header box on course/planner has no open state |
| About, FAQ, Privacy, How it's calculated, Data | footer of every frame; /about /faq /privacy /methodology /data | both | launch (Data ?) | No long-text template (headings, lists, formulas, table of contents) |
| 404, course not found / year not offered, site unavailable | /course-not-found; error.tsx; CRS-01 | both | launch | 57:6805 only covers "planner could not load" |
| Add-to-calendar (iCal) dialog | PLAN-08; 57:3127 button | both | launch | Which semester, file or subscribe link, January courses: unknown |
| Course tabs: Student evaluations, Prerequisites, Official description; "All answers"; all-terms table | team Course; CRS-04/05/08 | both | launch | Tabs are drawn, their content is not. Official text is long DTU HTML |
| Connect your AI | /connect; banner "Set it up"; footer | both | ? | Two links on the home page point to it |
| Sign-in, account, approvals, my plans, assistant panel, templates | /account, /approvals; team 08 | both | later | Account icon is drawn in every launch header: hide it or design what it opens |
| Help + guided tour | /help; FI I-6 | both | ? | Exists today; decide keep or drop (our footer has no link) |
| Share image per course, favicon, app icons | CRS-12; opengraph-image.tsx | - | launch | New brand (red, Outfit) has no artwork; today's is navy |

## 2. States of pages we do draw
| Missing thing | Where it comes from | Desktop / phone | When | Why a developer gets stuck |
|---|---|---|---|---|
| "Add to plan" picker: term choice, no plan yet, already in plan, not offered, 5-plan limit, save failed | CRS-03; team popover; plan-island-body.tsx | both | launch | Main button of the course page does something undefined |
| Planner for programmes without rules, BSc/BEng, no programme | dataset has rules for 5 MSc only | both | launch | Header, progress bar, legend and card labels all assume MSc 10/50/30/30 |
| Card "..." menu / move sheet, status (planned/passed/failed), private grade | PLAN-02; board.tsx | both | launch | Only remove-after-clash is shown; moving a course is not designed at all |
| Plan menu, rename, delete, 5 plans, Edit details, add semester, target ECTS | PLAN-09; team Plan menu | both | launch | "Move to autumn 2028" exists but there is no way to add or see a 5th semester |
| Create plan: dropdowns open, plan name, start from template / blank / import, "See an example" view | S9; planner.tsx start screen | both | launch | Import is part of sharing; only one filled-in sentence is drawn |
| "All filters" panel, chip dropdowns (Term, Level, Day and time, Workload, Sort), phone filter sheet, filter-caused zero results | S4; 57:5297, 57:547 | both | launch | App filters rating, ECTS, language, campus, department: no place drawn |
| Load more / pagination | SRCH limit; app "Next 25" | both | launch | Home shows 8 of 1,761 and then the footer |
| Metric states: Hidden, Too few, Small sample, No data on tiles, charts, rows; discontinued; schedule not published | CAT-11, CAT-17; S5 | both | launch | Only "pass/fail" and "new course" cards are drawn (57:6805) |
| Course page variants: pass/fail, new, discontinued + successor, old year + year picker, DTU notice, report-a-data-issue form | CRS-01/08, FDB-01 (P0) | both | launch | "2026–2027" is plain text; no report entry point anywhere |
| Undo/redo/history; confirmations for add, move, save; save failed; Safari 7-day warning; other-tab conflict; offline | PLAN-01; planner.tsx:387-571 | both | launch | One toast (remove) is drawn; PLAN-01 requires the warning |
| Loading: course page, planner, home compass | loader.tsx; DM skeleton rule | both | launch | Only result cards have a skeleton |
| Hover, focus, pressed, disabled, keyboard order | UX-01 | both | launch | Only the search field has a focus look |
| Compass: interaction, static/reduced-motion version, loading, keyboard/screen-reader version, which course the needle picks | ADR-012; 57:5297, 57:278 | both | launch | Biggest custom element on home has one still picture and no rules |
| Danish frames; 320 px; long names | UX-02/04 | both | launch | Sentence builder: the programme box is already 314 px wide on a 390 px phone (57:1598); "Mathematical Modelling and Computation" cannot fit at 320. No DA copy for the split sentence |
| 1024 / tablet and more than 4 semesters | code breakpoints | desktop | launch | Planner is 4 fixed columns; phone term tabs also fill the width at 4 |

## 3. Components (the file has 0 components and 0 instances: every element is a loose layer)
| Missing thing | Where it comes from | Desktop / phone | When | Why a developer gets stuck |
|---|---|---|---|---|
| Real component set with variants and names | layer tree of 56:499; team Components page has 30+ | both | launch | Layers are called "Link", "Text", "Container", "Icon": a button, link or checkbox looks the same in the tree |
| Course item: one component with variants | 57:5297, 6050, 4219, 278, 547 | both | launch | At least 5 shapes of "a course" with different fields; no rule for which shows what |
| Week grid component | 57:1679, 2477, 3127, 4219, 4896 | both | launch | 5 sizes and styles (black slot, underline, dashed, orange "! 2"); no rule for 3 courses, half-day alternatives, evening |
| Controls: button kinds, input, select, checkbox, range slider, chip, tabs | 57:1679, 3127 | both | launch | Sliders have no value labels, step or selected state; 3 different tab styles |
| Overlays: drawer, dialog, popover/menu, bottom sheet, info popover, tooltip | CRS-11; 57:4219 | both | launch | One drawer and one toast exist. The "i" icons on tiles open nothing |
| Header, phone tab bar, footer, banner, toast, check row, stat tile, chart, empty state, skeleton | all frames | both | launch | Would be rebuilt per page |
| Named icon set | 300+ layers called "Icon" | both | launch | No names to map to code icons |
| Touch hit areas | 57:2 says 44x44 | phone | launch | Drawn boxes are 18-26 px ("All parts" 53x18, "..." 20x20); hit area never shown |

## 4. Tokens
| Missing thing | Where it comes from | Desktop / phone | When | Why a developer gets stuck |
|---|---|---|---|---|
| Spacing and radius variables | variables read from 57:2477, 3127, 5297, 278, 1598: colour + text only | both | launch | Every value would be typed from measurement |
| Shadow, focus ring, motion, z-order, breakpoint/grid tokens | same; toast, drawer, search field have shadows | both | launch | Nothing to copy into Tailwind |
| Code names for colour and text variables | names like "press/red", "Colour direction/Body" | both | launch | No mapping to CSS names (code syntax field not verified) |
| Phone type styles | 57:278, 57:1598 headings | phone | launch | Large phone headings use no listed text style |
| Colour sheet does not match variables | 57:2 vs variables | both | launch | Sheet yellow #E0A100, variable star/fill #e9b100; two "normal/failed" greys #8a8080 and #9a8f8f; sizes 13 and 12 used but not on the sheet |
| Dark values | UX-03; team Home dark | both | later | Variable modes not verified; decide before naming tokens |

## 5. Contradictions, and things the data cannot do
| Problem | Where | Desktop / phone | When | Why a developer gets stuck |
|---|---|---|---|---|
| Footer says all course, grade and evaluation data "Updated 21 December 2026"; grades and evaluations are dated 29 November | footer; dataset data_as_of; CAT-12 | desktop | launch | Would publish a wrong date |
| "Where it fits" shows 3 named groups (Linear algebra, Statistics, Python); 02451 has no structured prerequisites, only one free-text hint | 57:2477, 57:710 "3 before" | both | launch | Cannot be generated from the API |
| "To pass: assignments must be approved first" and "4 hours" exist only inside free exam text | 57:2477 | desktop + phone row | launch | No fields to fill these rows |
| "Usual at DTU" and High/Low/Light/Heavy = "outer quarter of all DTU courses": no quartiles in the backend; summary stats have fail %, not pass % | 57:2, tiles, cards | both | launch | Needs new backend work and a written rule |
| Verdict sentence "You learn a lot, but..." has no rule | 57:2477, 57:710 | both | launch | Cannot be written for 1,761 courses in two languages |
| "4 passed / 5 passed / all 7 checks passed": the app returns problems only; the 7 checks are named nowhere | 57:3127, 3691, 6805 | desktop | launch | Nothing to count or list |
| No sample size on the 4 course tiles, "What students say", add-course rows, phone cards | 57:2477, 710, 4219, 278 | both | launch | Breaks UX-05 and the launch content rule |
| Card mini charts tell failed from passed by grey/blue only, no labels | 57:5297, 1679 | desktop | launch | Breaks "colour never alone" |
| Evening slot missing: 12100 (Tue 18-22) is in the Spring 2027 plan but not in "Fits my week"; add, course and timetable grids have no 18-22 row, though 02807 "Tue 18-22 fits" | 57:1679, 4219, 4896 vs 3127 | both | launch | Component cannot show a real slot |
| Plan checks behind the drawer show "1 warning"; same plan elsewhere also has "1 tip" (02282) | 57:4219 vs 57:3127 | desktop | launch | Which checks exist in this state? |
| Course has 4 tabs on desktop, 3 on phone, plus phone rows repeating two of the tabs | 57:2477 vs 57:710 | both | launch | Two navigation models for one page |
| Phone drops things desktop has: "See an example", ECTS total in add courses, 2 of 4 degree parts, card rating/pass/chart, "Further out is heavier" | 57:1598, 1424, 1020, 278 | phone | launch | On purpose or forgotten? |
| Shortened names with no data field: "Responsible AI" (full title elsewhere), "Human-Centered AI" | 57:1424, 2477, 5188 | both | launch | Developer would invent short names |
| Colour sheet: orange solid "only for a real problem" and edge colour "around everything you can press"; tiles use solid orange for Low, course cards use the soft line | 57:2 vs 57:2477, 5297 | both | launch | Two rules to choose between |
| Cards have only a bookmark; today's app and UX:154 have "+ Plan" and "+ Compare" with a compare tray | 57:5297, 1679 | both | launch | If removed on purpose, say so; otherwise tray and feedback states are missing |

## Not verified
Auto-layout and resizing behaviour, variable modes and code-syntax fields, prototype links, contrast ratios, hover states hidden in prototypes. Prerequisite data was checked for 02451 only. "No quartiles / no passed-check list" rests on a code search, not on running the API.
Note: `docs/design/2026-12-23-figma-handoff.md` (untracked) already records the no-components / no-tokens finding; my reading agrees.
