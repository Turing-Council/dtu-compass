# Working notes for our Figma file (temporary)

Delete this folder before the branch is merged. If a session has lost its context, read this file first, then
`../2026-12-23-figma-handoff.md` (TODO list) and `audit/fix-list.md` (decisions D1 to D25 and the tick list).

Goal: everything is ready to write the frontend in code. Say what was missing, build the missing components and pages
from shared components, have subagents double-check and build, add other colour palettes on their own page, keep TODOs.

## How to work on it
- Our file and the team original (view only, never edit it): their keys are not written here, this repo is public. Ask for them.
- Load the Figma skills figma-use, figma-generate-library and figma-generate-design, then open a session on our file.
- The builder is stored in Figma: node `70:501` is the code, `70:500` is the registry (component name to node id).
  Source: `figma/lib.js` (put `70:500` where it says `@REG@` when you write it back to `70:501`).
- `figma/GUIDE.md` explains the small building language and the rules. Give it to every helper with a short brief
  (examples in `figma/briefs/`). One page per helper, never two scripts on one page at once. Reviewers are not builders.
- A failed script is rolled back completely. At most 5 pictures per call. Frozen pages: New direction, Compass variants,
  Colour direction. Page ids: Components 71:499, Find courses 99:5578, Planner 105:5574, Colour palettes 105:8762,
  Course page 105:12724, Compare and saved 106:499, Foundations 106:27568, Info pages 111:27773,
  Account and assistant 113:68435, zz Build tools 70:499 (delete at the very end).
- Lessons: collect instances with `!i.id.startsWith("I")` before a loop. A cloned variant loses its property links, set
  `componentPropertyReferences` again. Texts with bold parts need `getRangeAllFontNames`. A child moved from a row to a
  column keeps `layoutGrow = 1`. The focus ring shows only with a fill and `clipsContent`. Menu has 30 variants, the
  maximum. Icon names are lucide names. Variant values hold no commas. After a sheet changes height, line up the phone
  screens again: `for (const s of figma.currentPage.children.filter((c) => c.type === "SECTION")) for (const f of
  s.children.filter((c) => c.type === "FRAME" && c.width < 400)) for (const k of f.children) if (k.layoutPositioning ===
  "ABSOLUTE" && k.width === 390 && k.height < f.height && k.height > 120 && k.y > 0 && !/^(Tab bar|Bottom
  action|Keyboard)/.test(k.name)) k.y = f.height - k.height;`

## Where it stands: step 7 of 11, "Fix the shared components"
Steps: 1 to 6 done · 7 fix the shared components · 8 fix and add screens · 9 Danish, dark, icons and Start here pages ·
10 code handoff notes · 11 check again, clean up, save a version. **No screen has been changed since the review.**

**Done in the library**
- Range slider (Handles Two, At most, At least), Filter panel (one handle, evening row, study line, aids, examiner,
  length, "Show fits my plan"), Filter menu Workload, icon redo-2.
- Menu: Undo, Redo, Make a copy, past semester can be chosen, Of=Grade, Of=Sort saved, Of=Plan row.
- Plan item: Taking now, Two semesters, No time yet. Plan progress: One failed, With thesis, Five semesters,
  Five with thesis (desktop and phone). Degree parts: "See all" on desktop.
- Check row and Plan checks: true texts, "Show hidden tips", "Show all link". Add to plan: State=Overlap; State=Choose
  now shows 02477. Calendar panel: only the semester, no ticks, starts on spring 2027.

**Still to do in the library** (page Components, one call at a time)
1. Semester card: second three-week box (August), hidden by default. A semester that is over says "Add a course you took"
   (set the label of "Add"; change `sem()` in lib.js). "Add a semester" = Add row after the last semester.
2. Workload tag and Compared tag: Level "Small sample" (Tag, neutral, no icon). Used under 30 answers or grades.
3. Search panel: remove the Enter hint at "Show all results". Menu item: bind minHeight to `size/control md` (40, phone 44).
4. Top bar Kind=Home: a dot on the menu button (property "Show dot"), like in Account button.
5. Split bar and Answer row: new axis Course = 02451 | 02476. 02476: 1,402 sign-ups, 94% passed, 1% failed, 5% did not
   show up. Learning 218 answers [0,0,5,22,191] 98% agree, 0% disagree. Motivation 215 [1,4,11,60,139] 93%, 2%.
   Feedback 216 [9,19,74,53,61] 53%, 13%. Workload 215 [2,16,88,72,37]: 8% less, 41% as expected, 51% more.
6. Menu Of=Account (popover and sheet): add "Data status", popover also "Help". Theme row hidden at launch. New description.
7. Select list (new, for the programme list: search, rows, nothing found; popover and sheet). Plan form: last choice
   "Another programme or exchange" with "How many semesters?", and "ECTS per semester" (20 to 35, step 2.5) in Edit plan.
8. Share panel: "Stop sharing" for plans in an account (after launch).
9. New shared parts, then swap the hand-built copies: Window; Add courses window (8 copies: 106:28528, 106:29533,
   106:30414, 106:31212, 111:84825, 111:85637, 111:86313, 112:30842); course side card (106:15241, 16 copies), Grades card
   (106:14695, 14), Workload card (106:14805, 13), prerequisite group (106:64583, 10); Compare group (in 106:32293, 40),
   saved row with button (106:32114, 8), switch row (106:32390, 5); On this page list (111:27907, 16), source row
   (111:30387, 9), quote cards (111:45028).
10. States: Account button focus needs a fill. Hover and focus for Pick row, Course row, Week slot, Semester tab, Question,
    Checkbox row. Focus for Plan row, Tab bar item. Disabled for Select field, Chip, Add row. A Hold button part
    (`components/motion/hold-button.tsx`).
11. Property names: "State" for hover, focus, disabled, loading; "Selected" Yes or No; "Label" main text; "Device"; "Look".
    Button and Icon button descriptions name the wrong kinds. Compare head and cell belong to `components/compare/`.

## Findings of the three reviewers (68 + 36). D = desktop, P = phone

**R1 Find courses, Course page, Compare and saved**
1 Blocker. P compare 106:43469, 106:55155: no way to add a third or fourth course, no "Only show what differs".
2 Filter menu note 111:41764: one handle, "at most", courses without answers are left out.
3 Blocker. Add to plan 106:70168, P 106:82900: 02451 overlaps with 02452 in the plan. Use State=Overlap; "Fits" with 02477.
4 Blocker. Compare button on the course page (106:14319, 106:80905, menu 106:83865): draw "In compare" with bar or toast (D7).
5 111:62104 and Saved 106:41300 must say the same: a fifth course gives a toast. 6 Compare 4 courses 106:32293, 106:35051:
34753 fits in autumn 2027. Say which semesters are checked. 7, 8, 9 check the filter screens 99:7498, 111:71128, 111:60242.
10 Teacher names are links to `/search?teacher=`. 11 Similar courses: no 02452, start with 02477. 12 P overview 106:80905:
row "Similar courses". 13 Draw "Saved" with a filled bookmark, D and P. 14 P course page: draw no longer offered, overlap,
hidden grades; one line in the notes for the others. 15 P compare: draw one course and adding a course. 16 Compare, nothing
chosen 106:31910: does the header link open the kept courses, does a shared link replace them? 17 Row "Grades based on" shows
sign-ups: call it "Sign-ups". 18 Pass or fail 106:73533: numbers of 02476. 19 Cards 62533 (17 answers), 02510 (27): "Small
sample". 20 Enter hint at "Show all 10 results" (111:39241, 99:6412, 106:38064). 21 Draw the menu Sort saved. 22 P "Share this
comparison"; D say what confirms the copy. 23 One teacher 111:67920: sort "Most taken". 24 One name "Fits my plan, Spring
2027". 25 P search 111:70011: rows 44. 26 Compare bar 111:61128, 111:62104, 111:73726: same launch tag as Compare. 27 Few
grades 106:75099: small sample on both tiles. 28 Saved comparing 106:41300: card says "Chosen". 29 Home while typing 99:6412:
add List end. 30 Search windows 111:38777, 111:39241, 111:39653: true Saved head behind them. 31 Official description
106:64881, 106:82495: one number of lines per device. 32 P site menu 111:74298: "Data status". 33 One name each: "DTU
recommends before" and "What it opens". 34 Report 106:77107: open it empty, draw the errors.

**R2 Planner, Account and assistant**
1 Blocker. Plan checks do not match the server (106:4481, 106:5139, 111:77604, 111:78151, 111:79063 and copies, import
preview, notes): D1, D22. No warning mark on the tab of Autumn 2026. 2 Blocker. Past semesters stay open: 106:3950,
111:77235, note of 106:4481 (D2). 3 Blocker. "Add my grade" 106:46514, 111:93676: menu Grade as popover and sheet, and a
passed course with its grade. 4 Blocker. Create a plan 106:3075, 106:3484, 111:76817: programme optional, open list (D3).
5 Blocker. Show the plan after Move to autumn 2028 (106:47278, 111:94204), D and P: screen A below. 6 Add a semester, July and
August. 7 Redo, ECTS per semester, tab "Suggested" (tag "Launch if there is time"). 8 Passed and failed 111:95262: One failed.
9 P: one sheet for a warning, one for a tip. 10, 11 Offline 106:65971, 112:23721: clashes stay, only the list of checks is
hidden; Share off with a reason; one offline add window (D12). 12 Thesis 106:31212, 112:30842: the plan with a thesis; tag
"needs backend work" (D24). 13 Timetable 106:27909, 106:28234, 111:79566, 111:79758: "Add a course" also on focus, a visible
button on the phone, a press on a course opens its menu. 14 "See all" on desktop 106:4481. 15, 16 Taking now, two semesters, no
published time: screen B below. 17 After the first plan 106:3950, 111:77235: a line that can be closed, "Saved in this browser
only. Safari may delete it after 7 days without a visit.", with "Download my plan". 18 Version history 106:68241, 112:29359:
start with "Imported the plan", assistant row after launch. 19 P import preview 112:30487: no arrow. 20 P programme without
rules 112:22485: next tab cut by the edge. 21 Calendar 106:61254, 111:100348: spring 2027. 22 Signed out while planning
115:11407: controls off, "Download my plan". 23 Signed-in planner 113:69217, 115:10418: Plans menu, delete text, stop sharing.
24 My plans 113:68441, 115:31058: draw the row menu. 25 Account 113:68709, 115:31297: language outside the form with Save.
26 Your data 115:4390, 115:37488: paragraph on the built-in assistant, facts confirmed by a person. 27 P signed in 115:31058,
115:31543: dot when a request waits. 28 All parts 106:57899: "Innovation course II. Mandatory, 5 ECTS. You have 02810."
29 P offline: status on its own line, one screen with a long plan name. 30 P add courses 111:84825, 111:85637: words "average"
and "workload". 31 "Search all courses" while a filter is on: "Search by code or name". 32 One name: "New plan". 33 Menu signed
out 114:1785: Saved 8. 34 Note 115:12953: the toast covers a title.

**R3 Library, tokens, gap list**
1 Blocker. No Danish screens (D16). 3 = R1.12 to 14. 4 Report a problem 106:77107, 106:77709: sending, nothing chosen, text
too long, too many reports, failed with the text kept. 5 Person icon at launch opens the menu Of=Account (D18). 6 Exam clash,
changed in another tab, newer version, July and August. 8 Course page: draw the year menu, terms menu, info popover (74:1381)
and tooltip (74:1375) open. 9 Compare: the browser will not save. 10 P find: many filters, fifth course, end of list, more
like, teacher, unknown filter: draw or note. 11 Foundations 106:27568: table with the order of layers. 12, 13 Handoff notes
below. 14 Share images, icons, 320 and 1024 px. 26 Help 111:40568, 111:65263: draw six steps. 27 Privacy 111:40324, 111:65081:
what Report a problem stores, whether a share link reaches the server. 28 How it's calculated 111:29713 says a normal value
gets no word, but tiles and cards say "Normal": change the sentence. 29 Footer on the phone: say the menu replaces it.
30 Foundations Motion 106:46443 and Home hero 96:6427 disagree: the compass floats a little at rest. 31 Foundations focus
sample 106:46281: chip State=Focus. 34 Data status 111:30247: "Report a problem" first. 20, 32 CSS: see below.

**Own findings**: exam card on all course screens says "4 hours" and "To pass", which no field holds: "Written", drop "To
pass". Notes of the shared link 106:68979, 112:29927, 106:69651, 112:30337: address `/plan/import#v1…` (D10). Calendar notes
106:61254, 106:61912, 111:100348, 111:100861: the tool export_plan makes the file, the plan goes without grades, nothing is
stored. Palettes text 105:10682: 510 combinations, not 490.

## New planner screens
- **A "Moved to a fifth semester"** (D, P): 20, 17.5, 10, 0 and Autumn 2028 with 02561, 5. Total 52.5. Toast "02561 moved to
  Autumn 2028" with Undo. Progress Fill=Five semesters.
- **B "Everything a plan can hold"** (D, P), checked with the real plan check: Autumn 2026: 02452 passed grade 7, 02456 passed
  grade 10, 02810 failed (not counted), January 38400 taking it now: 15. Spring 2027: 02282, 02504, 12100 (Tue 18 to 22), June
  empty, August 34752 Bio-inspired control for robots (elective): 22.5. Autumn 2027: 02805 and 41342 Ecocar Thu 13 to 17
  (elective, 10 ECTS, 5 here): 15. Spring 2028: Ecocar goes on, 5, and 41882 The Arctic Infrastructure and Society, 5, no
  published time (elective, 25 answers, small sample): 10. Autumn 2028: master's thesis, 30. Total 92.5 of 120: programme
  32.5 of 50, foundation 10 of 10, electives 20 of 30, thesis 30 of 30. Progress Fill=Five with thesis.
- **C "Every check, in words"** (D): one Check row for each of the 14 issue codes.

## New pages and the end
App icons and share images (site and per course, 1200 × 630) · Start here (what is in the file, page list, launch or after
launch, rules, tokens, open decisions) · Dark: copies of 99:5581, 106:14319, 106:5139, 99:8439, 111:77604 in mode 66:1 ·
Danish and small screens: home, course, planner, add courses, D and P, longest labels, 320 and 1024 px · click-through
prototype, no bouncing · page order · delete zz Build tools · save a version · fresh check of changed screens.
Map (`figma/export/map.mjs`): take an address only right after the launch tag, "Compare, only what differs" is
`/compare?c=…&differs=1`, an empty address means "opens on top of a page". `pull.mjs` reads a session log on another
computer: export components and screens again instead.
CSS (`figma/css.mjs`): add the four `--cat-*-tint` lines to "Old names" and `--radius-full: 9999px`, then run
`figma/csscheck/check-css.mjs` and `trial.mjs` again (last result: 0 missing, 510 pairs, 0 too low, 0 classes lost).

## Facts for the code handoff notes (checked in the code)
- **Stays**: all logic in `web/lib/` (plan, compare, discover, explore, format, programme, report, thresholds, search-params,
  course-miss, onboarding) and the server actions in `web/app/(site)/plan/actions.ts`. Only the view changes. Guests already
  have version history, undo and redo in the browser. `planner.tsx` (1510 lines) and `board.tsx` (1336) are split into
  `components/plan/*`.
- **globals.css**: colour blocks, `@theme` text scale and `label-mono` go, the reduced motion rule, `hit-pad` and `edge-fade`
  stay. Focus = outline 2px, offset 2px. **layout.tsx**: fonts Outfit and Inter in place of Poppins and JetBrains Mono,
  `themeColor #030F4F` changes, also manifest, icons and the two opengraph images. **motion.css**: 120, 180, 260 ms, no
  overshoot. **utils.ts**: add title, section, card, number, number-sm, course, input, input-lg, button, detail, small, tiny
  to the font size list of `cn`. **tests/tokens.test.mjs**: new pair list, no "three different chart colours", names with a
  hyphen, follow `var()` aliases.
- **Old to new**: glass, glass-hover, surface-raised → card; border-hover → border-strong; success → good; warning → check;
  error, destructive → bad; chart-bar → chart-pass; shadow-sm, md, lg, float → low, mid, high; text-h1 → title; text-h2 →
  section; caption → small; label → tiny or small in Inter. Removed at the end: chart-1 to 5, terrain, bit-0, glow, tc,
  sidebar, accent per programme. Files that use old names: glass 33, text-caption 50, text-body 24, text-h2 16, text-h1 11,
  text-label 13, label-mono 34, border-strong 24, rounded-full 35, shadows 11.
- **New browser storage**: saved courses, last searches, `taken-before`. New routes: `/saved`, later `/plans`.
- **Backend work**: thesis in a plan (`curriculum.py`: "not placed yet"), limits for Low and High and "usual" values, rules
  for "In short", 3-week courses in the calendar only if wanted. In the API but not used by the web: study_lines, aids,
  examiners, durations, pass_pct_min, avg_grade, min_votes, students_per_term. `export_plan` is not in `client.ts` yet.
- **Left out of the new design, name each as dropped or after launch**: grade terrain, Surprise me on home, personal rows,
  "Not this", basket, sort by title, fail rate and ECTS, excluded slots and days (old links must work), prerequisite graph,
  exam slot row, start from a template, setup checklist, guided tour and video, "Ask about this course", hold to delete.
- **Touch**: 44 px targets (Link in Degree parts, Done in Check row, Filter panel links, Page head back, Question, Switch need
  `hit-pad`), sheets need `env(safe-area-inset-bottom)`.
- **Build order**: tokens, fonts, tests → ui parts → header, footer, tab bar, search window → cards and results → course page →
  home compass → saved and compare → planner → info pages → remove old names → after launch: account, assistant, dark.

## Decisions a person has to take
Dark theme now or later. Fonts and colours differ from DESIGN.md and the ADRs. Workload is an answer from 1 to 5, not hours.
Sign-in and assistant are built but planned for later. Saved courses has no requirement yet. One `/plan` or also `/plans`.
Thesis needs backend work. Today's privacy text is wrong about cookies and sign-in. Progress bar in place of the donut. Which
compass on the home page. Danish sentences need a Dane. Nothing was tested on a real phone.
