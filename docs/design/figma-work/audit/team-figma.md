# Team original (l958V2EMcoRCHsczmwvovm) - what is on each page. Read in the browser 23 Dec 2026, view only.
Look: header = logo, Courses, Compare | Planner (red, tinted when active), search field with cmd-K, bookmark icon, account icon (signed in: red avatar "S2").
Footer black: DTU Compass, Made by Turing Council logo, data sources + "Updated 14 Dec 2026"; Use (Courses, My plan, Compare, How to use) / About (About, How it's calculated, FAQ, Privacy) / More (Connect your AI assistant, Source on GitHub, kurser.dtu.dk).
Page header pattern: white band with h1 + actions on the right + tabs underneath; content on grey canvas.

## Compare (2 frames)
- 06 Desktop: h1 "Compare courses", toggle "Only show differences". Table: first cell "3 of 4 courses"; a column per course = code chip, x remove, title, "BSc · Spring · Tue 13–17", button "+ Add to plan"; 4th column dashed "+ Add a course". Row groups: Students say (Rating star + Best tag; Learned a lot "Students who agree" %; Workload tag) / Results (Pass rate; Average grade "7-step scale") / Practical (Term and schedule, Level, Exam, Language, ECTS). Blue "Best" tag on the winner.
- 06b Empty: 4 dashed slots "Course 1..4", "Pick up to 4 courses to compare", "Search below, or press Compare on any course card or course page. Your picks stay here while you browse.", search field, "Recently viewed" rows (code, title, term/level/ECTS, rating, chevron) each with a "Compare" button.

## Saved Courses (6 frames)
- 12 signed in / 12c Guest ("5 courses · saved in this browser"): sort select "Recently saved", button "Compare all", tabs "Courses (5)" / "Special courses (1)", 4-col card grid with filled bookmark.
- 12b Empty: bookmark icon, "No saved courses yet", "Tap the bookmark on any course card or course page to keep it here. Without an account, saved courses stay in this browser.", "Browse courses".
- 12d Special courses: button "+ Create special course"; card = tag "Special course", ECTS, title, "Counts towards Electives", "In 2 plans", Edit, split button "Add to plan | v".
- 12e Special empty: "No special courses yet", "Create one for a project you agree with a teacher or a company. You can then add it to any of your plans.", "+ Create special course".
- 12f Create special course modal: Title, ECTS, Credit block select (colour square), Add to select ("Don't add yet"), "Create course".

## My Study Planner (27 frames)
- Overview: plan title with chevron menu + "Saved" tick; "MSc Human-Centered Artificial Intelligence · Autumn 2026  Edit details"; buttons Add to calendar, Share; card on the right with ECTS donut "37.5 of 120 ECTS" + legend (Programme-specific 27.5/50, Polytechnical foundation 10/10 tick, Electives 0/30, Thesis 0/30). Tabs Semesters / Timetable. "Plan checks" one-line panel "All 5 checks passed · ..." "Show 5 passed v". 4 semester columns (Semester 1 / Autumn 2026 / 15 ECTS), cards with category edge, "+ Add course", grey "3-week period / January 2027 / + Add 3-week course", dashed "Add semester / Autumn 2028".
- 05b Timetable: select "Autumn 2026 · Semester 1"; week table Mon-Fri x 8–12 / 13–17 / 18–22 with small slot code (E1A) in each cell, cards inside; "3-week period · January 2027" card row; right rail: search + "Recommended courses / Programme-specific courses that fit your free slots" list.
- My plans: cards (name, "Main plan" tag, dots menu, programme + span, ECTS planned bar 37.5/120, "1 problem · 3 warnings" | "All checks passed" | "No courses yet", "Edited 2 days ago"), "+ New plan".
- Plan menu open: list of plans (name, Main plan, ECTS, edited), Set as main plan, Rename, Duplicate plan, New plan, "See all plans". (No Delete here.)
- Autosave and Undo: "Saving…", toast "Removed 02450 from Semester 2  Undo".
- Share popover: "Share my study plan / Anyone with the link can view / link field + Copy link / Shared since 18 Dec / Stop sharing".
- Shared plan view only: "Shared by tobias_k · View only", "Copy to my plans", no add buttons, no plan checks.
- Plan checks states: 1 all good (one line), 2 warnings only, 3 problems and warnings, 4 marked as taken + passed open (grey rows, Undo), 5 marking a prerequisite as taken (round tick on row + popover "Mark 02450 as taken? Compass will count 02450 as passed before your master's and stop flagging courses that need it. Nothing changes at DTU." Cancel / Mark as taken).
  Row actions on the right: Move a course, Add to Autumn 2026, Review courses, Show courses, Undo. Order: errors first, then prerequisites, then warnings.
- Issues in semesters: red "!" marker on the card corner, popover "Timetable clash in Autumn 2026 / 02452 and 02456 are both on Mon 13–17. / See in Plan checks"; hovering highlights the row.
- Timetable clash: two cards side by side in one red outlined cell, label "! Clash · E1B".
- Credit block modal (Programme-specific courses): progress "27.5 of 50 ECTS in your plan / 22.5 to go", rule cards (Innovation course Done, Core course Done, Core choice 12.5 of 10, Advanced courses 5 of 30 with checkbox rows + "Show all 38 courses"), footer "2 selected · 10 ECTS / Add 2 courses".
- Create plan, 5 steps ("Step 1 of 5 · Programme"): 1a degree select (Master's; Bachelor "Coming later"), 1b programme select open, 1c programme chosen + donut overview, 2 start select + "Your plan starts with 4 semesters" chips, 3 specialization radio list (optional) + 3b its courses with progress, 4 courses (tabs Saved / Specialization / Recommended, Skip), 5 name + "Make this my main plan" + summary with Edit links. NOTE: Notion MVP replaces this by ONE short modal: degree + programme, start term, name.
- Add course modal: tabs Search courses / Saved (3) / Master's thesis / Special course. Title "Add to Semester 3 · Autumn 2027". Search + "Filters · 2" button; filters panel (Credit block, Term, Schedule "Fits my schedule", ECTS, Language, Level, Clear all), active filter chips with x, "Autumn 2027 · 24 courses", checkbox rows: code, title, status tag (Fits, Clash · Mon 13–17, Already in Semester 1 disabled, Spring only disabled, Any semester), ECTS. Footer "2 selected · 10 ECTS / Add 2 courses to Semester 3". Thesis tab: Size, Start, Title (optional), "+ Add thesis". Special tab: Title, ECTS, Credit block, Add to, "+ Create course".
- Proposal "Schedule codes: time first": always day and time first, DTU code only in brackets or on hover; hover on a slot code shows a mini week.
- Note "Degree structures": MSc 120 (10/50/30/30), BSc 180 (55/15/35/20/15–20/35–40), BEng 210 (internship 30, rest per study plan). Blocks come from data, not hard-coded.
- There is at least one comment pin on "Plan checks · States".

## Course (10 frames)
- Page head (white band): code chip + "2026-2027" year picker, h1, chips (5 ECTS, Spring, BSc, English, Lyngby), red link "Official course page on kurser.dtu.dk", actions on the right: Save (bare red, bookmark), Compare (outline, arrows icon), + Add to plan (red). Tabs: Overview, Student evaluations, Prerequisites, Official description. Right rail "Course details" on every tab: Teaching (Tuesday 13–17, Spring · 13 weeks, mini week grid), Exam, Aids, Grading, Campus, Language, Level, Teachers (avatar initials, name, role).
- Overview: 4 tiles (Rating 3.8, Workload Heavy, Pass rate 74% + bar, Average grade 5.3, each with info icon and trend arrow), Summary + "See the full description", Prerequisites rows (Required / Prior knowledge / Recommended chips "Mathematics one of 5 courses" / Leads to chips "and 3 more") + "See all prerequisites", Grades mini chart "373 results" + "See details", Workload card (word, 3.8, split bar, legend 63/31/6 %) + "See details", Student evaluations (3 quote cards, % agree, 10 dots) + "See all evaluations". Info hover card "Pass rate: All terms 74%, Spring 2026 77%, Spring 2025 78%, Results from 5,995 graded students."
- Prerequisites tab: "Where this course fits" graph: Recommended before (3 groups "Any of 01001, ...") -> This course (red card) -> Leads to (5 cards with rating + term). Legend Required solid / Recommended dashed.
- Student evaluations tab: 4 question cards (1.1, 1.3, 1.4, 2.1) with 5 bars, %, "1,345 answers".
- Official description tab: General objectives, Learning objectives (bullets), Exam card (Form, Aids, Also required, Grading).
- Popover Add to plan: "Add 02451 to My HCAI plan": Semester 2 · Spring 2027 "Fits: Tue 13–17 is free", Semester 4 "Fits: nothing planned yet", Semester 1/3 disabled "Not taught in autumn", "Other plan…".
- Modal Grades: term select, 4 numbers with info + change tag, 7 bars (% on top, count under), legend, "Absent · not in chart 33" + info tooltip, "Last 5 terms" table (Term, Avg grade, Fail rate, Graded, Rating, Responses), older terms "(as 02450)".
- Modal Workload: select "All terms", 5 bars with count + %, 3 numbers (3.8 average, 37% as expected or less, 63% more than expected), sample line.
- Options "Add to plan · split button": Current / one click adds to main plan and button becomes "✓ In Semester 2 | v" with toast "Added 02451 to Semester 2 of My HCAI plan  Undo  Change" / arrow opens the picker.
- Comment on Grades modal: "change toggle for input selector" (already done: it is a select).

## Components (3 frames, 30+ real components with states)
Rule on the page: "Change a component here and every page updates."
- Actions: Button (Primary / Secondary / Ghost / On navy(dark) x Default / Hover / Disabled, 40px high), Icon button (default, hover, active, disabled), Split button (default, open, added = "✓ | v" white).
- Inputs: Text input (default, focus, error, disabled, hover), Search field (Large with red Search button, Small with cmd-K, Used with Clear), Select (default, open, disabled, hover, focus, error; optional colour swatch), Select option (default, hover, selected, disabled + right note), Checkbox (unchecked, hover, checked, in plan, disabled), Radio (4 states), Chip (default, selected, hover, disabled).
- Navigation: Header desktop (default, account menu open, signed in, signed in with menu open), Footer desktop, Tab (active, inactive, hover), Account menu (guest: "Sign up or Sign in", Language EN/DA, Theme system/light/dark; signed in: name, My account, Language, Theme, Log out), Plan menu, Stepper (Step 1–5 of 5).
- Courses and data: Course card v2 (default, hover, saved): red code chip, ECTS + bookmark, title, "Spring · Tue 13–17 · BSc", star 3.8 (n), workload badge, pass rate + meter, avg grade. Course row (default, hover). Course code chip. Schedule slot (code + time + mini week). Tag. Workload badge (Heavy, Normal, Light). Metric tile. Meter (default, warning). Evaluation card. Section head (title + link).
- Planner: Check row (Problem, Warning, Passed, Marked as taken, Prerequisite + hover "Already taken? Mark as taken"), Save status (Saved, Saving…, "Saved in this browser · Sign in to keep it"), Add to plan popover.
- Feedback: Tooltip (Short, Simple definition, Data with numbers, Plan problem with link), Toast ("Removed 02450 from Semester 2  Undo").
- Brand and icons: DTU Compass lockup, 19 icons (plus, share, calendar, bookmark, search, x, filter, sort arrows, arrow right, chevron down, globe, contrast, person, info, check, pencil, sun, moon, monitor).
- NO phone components (no phone header, tab bar, sheet), no modal shell, no pagination, no skeleton, no empty state, no table, no chart component, no switch.
- Foundations: surface/canvas F6F4F4, card FFFFFF, subtle F1EDED, inverse 1A1717, inverse-900 0F0D0D, inverse-700 2B2526; line/line E8E0E0, line-strong D6CCCC, input A99D9D; text/ink 1A1717, ink-2 3D3636, muted 5F5757, subtle 8C8282, white, on-inverse-muted CFC6C6; action/action 990000, action-tint FBF3F3; data/fail C55F3A; study-line/hcai FC7634, mmc 79238E, as 1FD082, cse 2F3EEA.
- Type: Display Outfit 52/60, Heading L 40/48, Heading 28/36, Heading S 22/28; Title Inter SB 18/26, Title S 16/24, Body L 18/28, Body 16/24, Body S 14/20, Body S Strong, Label Medium 13/18, Label strong, Caption 12/16, Number L 30/38, Number M 22/28, Number S 16/22, Button SB 15/20.
- 8 rules: red for buttons, links, focus; one primary button per view; course codes Inter Semi Bold never mono; tabular figures; sample size on every grade chart; study-line colours only as small dots; cards white, 1px line, shadow only on search field and floating menus; near-black for planner band and footer; dark theme from the same tokens.
- Comment on Foundations: "there are problems with whites between cards, inputs etc" -> open issue: white input on white card on near-white canvas is hard to tell apart.

## Brand (5 frames) "Three options for giving Compass its own identity"
- A Campus (recommended): light DTU red 990000, DTU yellow F6D04D, text 1A1717, muted 5F5757, page FFFFFF, tint FBF3F3, line E8E0E0 / dark: red F0626A, yellow F6D04D, text F5F1F1, muted B4A9A9, page 141213, tint 221819, line 3A3132. Outfit + Inter. Logo: ring + needle pointing north-east in red; "DTU" light + "Compass" bold.
- B Evergreen: dark primary 3CC2A8, amber FFB84D, text E7F2EF, muted 95B3AB, page 0B1A17, mint panel 102620, line 234038 (light values below). Plus Jakarta Sans + Inter.
- C Signal: light ink 16141F, lime B8F03C, star/success 5E9600, muted 5C5A66, page FFFFFF, lime panel F3FADF, line E4E6DC. Bricolage Grotesque + DM Sans.
- Grade chart before / after: grey bars -> blue pass bars + grey fail bars.
- Exact palettes (light | dark): 
  - A Campus: primary 990000 | F0626A; highlight F6D04D | F6D04D; text 1A1717 | F5F1F1; muted 5F5757 | B4A9A9; page FFFFFF | 141213; tint FBF3F3 | 221819; line E8E0E0 | 3A3132
  - B Evergreen: primary 0E6B5C | 3CC2A8; accent amber F2A93B | FFB84D; text 0F2E29 | E7F2EF; muted 557069 | 95B3AB; page FFFFFF | 0B1A17; mint EEF6F3 | 102620; line D6E5E0 | 234038
  - C Signal: primary ink 16141F | C6F24E; highlight lime B8F03C | C6F24E; star 5E9600 | C6F24E; muted 5C5A66 | A3A1AD; page FFFFFF | 111014; lime panel F3FADF | 1A1D12; line E4E6DC | 2E2D36

## Home (8 frames)
- Homepage: header without search (search is in the hero); red strip "Ask about courses in your AI assistant" (Claude, ChatGPT, Cursor, VS Code logos) + "Set it up"; badge "Made by Turing Council"; h1 "What do you want to study?"; "Grades, workload and student ratings for 1755 courses, directly from DTU."; big search field with red Search; "Try searching by a course code, name, or describe what you want in your own words."; "Course data from kurser.dtu.dk, updated 14 Dec 2026"; right: featured course card with 4 numbers + 7 bars. "1,755 courses" + 4-col grid of Course card v2 (2 rows), footer.
- Home scroll (default + "2 Compact"): sticky second bar: search with cmd-K, "1,755 courses", "Sort: Most popular", black "Filters" button; grid + skeleton cards while more load (infinite scroll).
- 01C Filters open inline: right panel 296px in the grid (grid goes 4 -> 3 cols): Term, Level, Programme, Language, Exam type (selects), Exam details multi-select open with 6 checkboxes, ECTS range slider, Workload range, Rating range, "Fits my schedule" mini week grid with ticks + "Use main plan".
- 03 Search modal empty: "Search courses, codes or describe what you want", Esc key; Recent searches (3), Try (2); footer keys "to move / to open / to close".
- 03b typing: Courses (3 course rows, first highlighted), Search "See all courses matching ... 38 courses".
- 08 Account signed in: "Signed in with your DTU student account · sNNNNNN@student.dtu.dk"; Profile (Username, DTU email verified/locked, Programme, Starting period, Save changes); AI assistants (Claude connected 2 Dec, Disconnect, + Connect an assistant, Advanced: personal access tokens); Your data (Download, Delete account).
- Homepage Dark: dark tokens, red F0626A.
NOT in the team file at all: any phone frame, About, How it's calculated, FAQ, Privacy, How to use, Connect your AI assistant, Data, Approvals, plan import/preview, 404 / course not found / unavailable, no search results, planner empty, assistant panel, tour, print, Danish.
