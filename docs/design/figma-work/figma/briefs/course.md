# Your page: "Course page"
Read `docs/design/figma-work/figma/GUIDE.md` first and follow it. Then build all screens below on the Figma page **"Course page"**. All are **Launch** unless marked. Route `/course/02451` (old year: `/course/02451/2024-2025`). Header `here: "Courses"`. Sources: code-inventory.md 1.3 and 1.4; `desktop.mjs` lines 37 to 76, `mobile.mjs` lines 18 to 26; `colour-src/png/course.png`.

## Decisions already taken (keep them)
- No written verdict sentence. The big line under the tiles is built from the tags, so it works for all 1,761 courses: "Heavier than usual. Lower grades than usual. Fewer pass than usual."
- Prerequisites and exam: show DTU's own text. A list of courses only where the data has course codes. No invented fields.
- Every tile, chart and list says how many grades or answers it is based on.
- The same four tabs on desktop and phone.
- Report a problem is a quiet link at the bottom of the side card, and in the "…" menu.

## Facts for 02451
Tiles (the defaults of Metric tile are right for this course). Grades: 4,845 grades, 5,995 sign-ups from 2020 to 2026, with the old code 02450. Sign-ups: 74% passed, 17% failed, 9% didn't show up. Workload: 6% less time, 31% as expected, 63% more time, 1,318 answers.
Questions (1,345 answers): learning 78% agree, 8% disagree, average 4.1 of 5; motivation 57 / 24, 3.5; feedback 63 / 15, 3.7.
Terms (sign-ups, average, passed): Autumn 2020 617, pass or fail, 89%; Spring 2021 540, 5.4, 72%; Autumn 2021 628, 5.9, 78%; Spring 2022 506, 5.6, 74%; Autumn 2022 575, 5.5, 74%; Spring 2023 441, 5.2, 71%; Autumn 2023 633, 5.2, 70%; Spring 2024 579, 4.7, 67%; Autumn 2024 533, 5.3, 74%; Spring 2025 537, 5.0, 70%; Spring 2026 406, 4.9, 69% (first term under its own code).
Teaching: Tuesday 13–17, slot F4A. 13 weeks, February to May, Lyngby campus. Exam: written, 4 hours, no aids, 7-step scale, external examiner; assignments must be approved before the exam. Teachers: responsible Bjørn Sand Jensen, with Morten Mørup and Georgios Arvanitidis.
DTU recommends before: "Basic course in linear algebra and calculus, basic knowledge of probability theory or statistics, basic knowledge of Python" = linear algebra and calculus: one of 01001, 01002, 01003, 01004, 01005; statistics: 02402 or 02403; Python: 02002 or one of 7 others. Nothing is mandatory. After: 02456 (Autumn), 02477 (Spring), 02517 (Autumn), 02820 (Autumn, in Danish), 34231 (Autumn). Overlap: 02450 (old code), 02452: ECTS for only one.
Official text: get it with the tool `mcp__44f9fc08-088d-4958-b46c-45d94f81a42a__get_courses` (codes ["02451"], detail "full"; load it with ToolSearch). It is DTU's text: use the first lines of each part and cut with "…" or "Read more", keep real lengths for the 8 learning objectives.

## Desktop
Body: left column 876, right side card 380, gap 24, padding 28/80/72 (that is `body`). Tiles 4 × 207, gap 16. White cards radius 12, padding 24.
1. **Overview** (banner off): tiles; tag line (style Section title, max 760 wide); cards Grades (menu All terms, Grade chart, "Of everyone who signed up", Split bar, source line), Workload, Where it fits (short: what DTU recommends, then the five courses after it as Course link rows in two columns), What students say (3 answer rows, key, link All answers), Average grade by term (Trend chart), Similar courses (4 rows `row(code)`: 02452, 02477, 02463, 02582, link "More like this"). Side card: Teaching with week grid, Exam, Teachers, Sources (kurser.dtu.dk, karakterer.dtu.dk, evaluering.dtu.dk) and "Something wrong? Report a problem".
2. **Student evaluations**: menu for the term; the three questions; the workload question; then the table "Every term" with Term row (Head row first; newest term on top).
3. **Prerequisites**: DTU's own words; three groups with their codes, "In your plan" or "Passed" where true (example student has passed 02402 and 02002); "These are recommendations. You can sign up without them."; what it opens; courses you cannot combine it with.
4. **Official description**: the parts of DTU's text with a contents list on the left (Contents link), "From kurser.dtu.dk, in the language DTU gives."

## Desktop states
5. **Add to plan** open under the button: four small crops (height about 720) for Choose, Clash (use 02561 as the course), In plan, No plan.
6. **Added**: button now "In your plan" with a check, toast "02451 added to Spring 2027" with Undo.
7. **Already have an overlapping course**: overview top part with the banner on (02452 is in the plan).
8. **Pass or fail course** 02476 Machine Learning Operations: January, 3 weeks (Week mini "Full days"), 94% pass, 1,402 sign-ups, workload 3.6 Normal, rating 4.4 High (218 answers); no average.
9. **New course** 02820 Explainable AI and user experience: Autumn, Tue 8–12, in Danish, oral exam and report; nothing measured yet. Tag line: "New course. Grades and answers come after the first exam."
10. **Few or hidden grades**: a top part with tiles Small sample, Too few, Hidden side by side, each with its text, and Grade chart Hidden below.
11. **Older year**: banner Info "You are looking at 2024–2025", action "See 2026–2027".
12. **No longer offered**: 02450, banner Warning "This course is no longer offered", text "02451 takes its place.", action "Open 02451"; no Add to plan button.
13. **Report a problem** (Modal): what is wrong (4 radio rows: Time and place; What you need before; Grades or evaluations; Something else), optional text with "0 of 4,096", privacy line "We store your note and the course code, nothing about you.", button "Send report"; second crop: sent, "Thanks. We'll check it."
14. **Loading**: head stays, skeletons for tiles and cards.
15. **Course not found**: page with "No course 02999", "It may be new, renamed or mistyped.", search field, "Did you mean" with 3 rows.

## Phone (tab bar replaced by Bottom action "Add to plan"; Top bar Back with "Show compare" on)
16. **Overview**: head, tiles 2 × 2, tag line, Grades, Workload, Teaching, then three rows that open the rest: "Where it fits, 3 before, 5 after", "What students say, 78% learned a lot", "Exam and teachers, written, 4 hours".
17. **Student evaluations**. 18. **Prerequisites**. 19. **Official description**.
## Phone states
20. Add to plan sheet: Choose, and Clash. 21. "…" menu sheet (Menu, Sheet, Course). 22. Added, with toast above the bottom action. 23. New course 02820. 24. Course not found.
