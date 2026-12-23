# Fix list after the independent review (23 Dec 2026)
Sources: reviewer 1 (Find, Course, Compare: R1.n), reviewer 2 (Planner, Account: R2.n), my own code check (M), launch scope page (S). Reviewer 3 (library, tokens, gap list) still running when this was written.
Status: [ ] open, [x] done. L = library first, then screens.

## Decisions
- D1 ECTS warnings: the server sends one per semester (>5 off target). The web shows them as ONE row: "3 semesters have fewer than 30 ECTS" / "Autumn 2026 has 20, spring 2027 has 17.5 and autumn 2027 has 15." Button "Add courses". Count stays 1 warning. No ECTS mark on phone tabs (tab shows the number). After the fix autumn 2027 has 10.
- D2 A semester that is over stays open for planning: add row says "Add a course you took" (starts as Passed), Move to allows it (says "Teaching is over", still choosable).
- D3 Programme is optional: last choice in the list "Another programme or exchange", then the form asks "How many semesters?" (30 ECTS each).
- D4 More than 4 semesters: rows of three. "Add a semester" after the last card / tab. Thesis row stays in the last semester of the normal length. July and August courses get their own 3-week box under June when one is added.
- D5 Undo = toast, Cmd Z and version history. Redo = Shift Cmd Z or choose the newer version. ECTS per semester (20 to 35) moves into Edit plan.
- D6 "Fill this term" (exists today, P0) = third tab "Suggested" in Add courses, tag "Launch if there is time".
- D7 Compare is the same everywhere: it puts the course in the bar. On a course page the button then says "In compare"; desktop shows the bar, phone shows a toast "02451 added, 2 of 4" with "Compare" (the bottom is taken by Add to plan). A fifth course gives the toast, never an off item.
- D8 One-handle sliders where the server only has one end: workload at most, pass rate at least, rating at least. Average grade and ECTS keep two handles.
- D9 Small sample (<30) replaces the level word everywhere, cards too.
- D10 Shared link /plan/import#v1… opens the view-only page (no /plan/shared). Pasted text or a file opens the preview. Fix 4 notes.
- D11 Calendar file comes from the tool export_plan (weekly teaching in autumn and spring only; 3-week courses are not in it; dates known autumn 2026 to spring 2029). No lib/ical.ts. Panel: only the semester, no ticks. Starts on spring 2027.
- D12 Offline: clashes stay (the browser sees them itself), only the list of checks is hidden. Share is off with a reason. Add window: one offline screen.
- D13 "Fits my plan" is After launch in the launch list: switchable property on the filter panel, say so in the notes.
- D14 More filters gets Study line, Aids, Examiner, Length (all in the server already). Assignments: no field on the server, left out.

## Library
- [ ] L1 Range slider: Handles=One (R1.7). Filter panel: D8, D13 with evening row and 12100 (R1.8), D14 (R1.9), name "Fits my plan, Spring 2027" (R1.24)
- [ ] L2 Filter menu Workload: slider "at most", note rewritten (R1.2)
- [ ] L3 Menu: Of=Grade (R2.3), Of=Plan row (R2.24), Of=Sort saved (R1.21), Plans + "Duplicate" (S), Move to: Autumn 2026 choosable (D2)
- [ ] L4 Plan item State=Taking now (R2.15)
- [ ] L5 Plan progress Fill=With a failed course (R2.8), With the thesis (R2.12)
- [ ] L6 Degree parts desktop "See all" (R2.14)
- [ ] L7 Add to plan State=Overlap (R1.3)
- [ ] L8 Workload tag Level=Small sample (R1.19)
- [ ] L9 Search panel: no Enter hint at "Show all" (R1.20), rows 44 on phone (R1.25)
- [ ] L10 Calendar panel (D11, R2.21)
- [ ] L11 Select list (programme list, new) + Plan form: another programme, ECTS per semester in Edit (R2.4, D5)
- [ ] L12 Plan checks / Check row texts (D1); phone sheets for a warning and a tip (R2.9)
- [ ] L13 Top bar menu button with a dot (R2.27)
- [ ] L14 Split bar and Answer row with the numbers of 02476 (R1.18)
- [ ] L15 Site menu: Data status (R1.32)
- [ ] L16 Account language outside the form (R2.25)

## Find, Course, Compare
- [ ] R1.1 phone compare: Add a course + only what differs · R1.4 pressed Compare and Saved states, desktop and phone (R1.13) · R1.5 Saved note · R1.6 34753 fits autumn 2027 · R1.10 teacher names are links · R1.11 Similar courses without 02452 · R1.12 phone Similar courses row · R1.14 phone: no longer offered, overlap + notes · R1.15 phone compare: one course, adding + notes · R1.16 notes · R1.17 row "Sign-ups" · R1.22 "Share this comparison" · R1.23 sort Most taken · R1.26 tags · R1.27 tag on pass rate · R1.28 cards Chosen · R1.29 List end · R1.30 saved head · R1.31 one number of lines · R1.33 one name per list · R1.34 report form opens empty
## Planner
- [ ] R2.1 D1 everywhere · R2.2 D2 · R2.3 grade screens · R2.4 list open · R2.5+6+12+15+16 screen "Five semesters" with thesis, two-semester course, no published time, taking now, grade, add a semester · R2.7 D5 D6 · R2.9 phone sheets · R2.10+11 D12 · R2.13 timetable add · R2.17 storage line on the new plan · R2.18 history list · R2.19 arrow · R2.20 tabs cut · R2.21 calendar · R2.28 02810 rule row · R2.29 status on its own line · R2.30 words · R2.31 field text · R2.32 one name "New plan" · D10 notes
## Account (after launch)
- [ ] R2.22 signed out: everything off or allow · R2.23 signed-in Plans menu, delete, share with Stop sharing · R2.24 menu drawn · R2.25 · R2.26 privacy text on the built-in assistant · R2.27 · R2.33 Saved 8 · R2.34 note
## Mine
- [ ] App icons and share images (new page) · Start here · Dark · 320 px check · Danish and long names check · click-through prototype (launch scope asks for it) · hero badge "Made by Turing Council"? · palettes text 490 to 510 · page order · delete build tools · version · memory

# Reviewer 3 (library, tokens, gap list): R3.n
## Decisions
- D15 Undo/Redo: Plan head gets no new buttons (launch scope says "undo toast"). Undo + Redo go into the Plans menu as the first group (Undo "Moved 02456", Redo), with Cmd Z / Shift Cmd Z. That keeps PLAN-10 (P0) without a crowded head.
- D16 Danish: 8 screens (home, course, planner, Add courses; desktop + phone) on a page "Danish and small screens" with the longest labels; also 320 px and 1024 px.
- D17 Phone course states: draw no longer offered, overlap, hidden grades; for the others one line in the desktop note "Phone: same content, stacked".
- D18 Account button at launch: person icon opens a small menu "Language, Theme(later), How it works" -> decision: at launch the icon is NOT shown (launch list says header has "account menu" though). Keep icon, menu at launch = Language + Help + Data status; sign-in row after launch. Draw it.
- D19 New shared parts: Window (shell), Add courses window, side card (Fact card), Grades card, Workload card, Prerequisite group, Compare group, Saved row, Switch row, Contents list, Source row, Quote card. Make components from the existing frames and swap the hand-built copies.
- D20 Names of properties: one rule. "State" for hover/focus/disabled/loading, "Selected" = Yes/No for chosen things, "Label" for main text, "Device" for Desktop/Phone, "Look" for shapes. Renaming a property keeps instances. Do it by script.
- D21 Hold button part + Loading for other kinds: Loading = same rule (spinner + word) described; hold button drawn.
## List
- [ ] R3.1 Danish · R3.2 undo/redo · R3.3 = R1.12-14 · R3.4 report states · R3.5 account menu at launch · R3.6 exam clash, no published time, changed in another tab, newer version, July/August · R3.7 Make a copy · R3.8 year menu, terms menu, info popover, tooltip open · R3.9 = R1.15 · R3.10 phone find notes · R3.11 layer order · R3.12 handoff doc · R3.13 dropped list · R3.14 share image, icons, 320
- [ ] R3.15-19 shared parts · R3.20 --cat-*-tint in Old names · R3.21 account button focus · R3.22 focus/hover · R3.23 hold button · R3.24 names · R3.25 descriptions · R3.26 help six steps · R3.27 privacy: report + share link · R3.28 "Normal" sentence · R3.29 footer on phone · R3.30 motion "floats" · R3.31 chip focus · R3.32 --radius-full · R3.33 disabled select/chip/add row · R3.34 data status link · R3.35 compare paths · R3.36 old styles prefix (NOT: old collections belong to frozen pages, only say so)

# Found with the real plan check (validate_plan on the example plan), 23 Dec
- D22 The server returns 1 error + 16 warnings for the example plan: 13 × recommended_prereq_missing, 3 × ects_off_target. The web groups them: ECTS warnings in one row; prerequisite hints in ONE ROW PER COURSE of yours, shown as a tip. For 02282: groups (02105 or 02326) and (02110) -> "02282 builds on two courses" / "02105 or 02326, and 02110. Recommended, not required. Have you taken them?" -> "I've taken them". The answer is kept in this browser (new key `taken-before`: course codes), never in a link; the web hides hints whose missing_any_of holds one of these codes. Under the list: "4 tips hidden, you know these already. Show". At most 4 rows, then "Show all 7". The drawn plan = Alex has marked the other four courses.
- D23 New screen "Every check, in words" (desktop): one Check row for each issue code (14 codes).
- D24 Thesis: the server cannot hold a thesis in a plan (curriculum.py: "not placed yet, a later phase"). Drawn "Add master's thesis" needs backend work -> list it, tag it "Launch, needs backend work".
- D25 Two-semester course: ECTS split over the semesters (41342 Ecocar 10 ECTS = 5 + 5), item in both semesters: "Goes on in spring 2028" / "Started in autumn 2027". Real example plan "everything": A26 02452 passed 7, 02456 passed 10, 02810 failed, Jan 38400 taking now = 15; S27 02282 02504 12100 + Aug 34752 = 22.5; A27 02805 + 41342 (Thu 13-17) = 15; S28 41342 + 62533 (no time) = 10. 62533 is BEng and "does not count" -> use another course without a time, or show exactly this warning.
