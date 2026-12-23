# Planner: second round, after the independent review (23 Dec 2026)

Work only on the page "Planner". Library changes are done before you start (last part). D = desktop, P = phone, R = number in the review.
Desktop and phone tell the same story: when you change a sentence, look for its twin on the other device.

1. **R1 (wrong promise)** P 111:98400, 111:98871, 111:99354 and Shared plan 112:29927. The server does get the plan: `planLink` and `checkPlan` in
   `web/app/(site)/plan/actions.ts`. Share notes: "Our server gets the plan without grades, makes the link and stores nothing." Shared plan, D 106:68979 and P:
   "The part after # is not sent when the page opens. The plan then goes to our server without grades to be checked. Nothing is stored."
2. **R2 (wrong promise)** P 111:94737, 150:78370, 111:98871: "The status goes with the plan to the checks and into a shared link, the grade never does."
3. **R3** D 150:70853, P 150:82023: grades 02 to 12 set Passed. 00 and −3 set Failed and the ECTS stop counting. A failed course with a grade says "Failed, 00".
4. **R4** P 150:77769: the row in autumn 2028 is "Add master’s thesis", as on D 150:84254.
5. **R5** Programme list: both lists (D 106:3075 and its open list, P 150:80500) show at least one bachelor's programme, "BSc in Software Technology".
   Note: "Bachelor’s programmes are in the list too. They have no degree rules yet, so the plan shows only the total." Take the true name from
   `get_dataset_info` (MCP tool, study lines).
6. **R6** Create a plan, D 106:3075 and P 111:76817: "An answer is needed. Another programme or exchange is an answer too."
7. **R7** P 150:80873: "One row for semesters with too few ECTS, another for too many. The limit is 5 ECTS away from ECTS per semester (Edit plan)."
8. **R8** The phone uses the desktop words: "3 semesters have fewer than 30 ECTS", "2 semesters have fewer than 30 ECTS". Every phone screen, sheet and preview.
9. **R9** One rule on the phone: **only a problem stands on top, and only on the tab it belongs to.** Warnings and tips are in Plan checks. Move the cards on
   111:79063, 111:95262 and behind 150:82023. The rule stands in the note of 111:77604.
10. **R10** Offline D 106:65971, P 112:23721: the week marks a slot with two courses itself, as today (`board.tsx`, the week grid). All other checks come from the
    server (OPS-02) and stay as they were at the last connection, with the time. Exam clashes too. Say so, take out "finds clashes itself".
11. **R11** Offline, Add course: new screen on D (copy of 106:65971 with the add window over it) and a line in the P note. The search says "Searching needs the
    connection." with "Try again"; move, remove and status work without it.
12. **R12** P offline banner gets "Share and Add to calendar need it too." Note: both are off in Plans, with "Needs the connection".
13. **R13** D 150:87479, three more rows, true examples (use `validate_plan` to find them, stop after five tries and then write the case only in the note):
    three courses that clash only together: "These three courses can’t fit together in autumn 2027" · two courses in one 3-week period: "Two courses in January 2028" ·
    a needed course that is planned too late: "28412 needs 28311 first, and it is planned later", button "Move 28412".
14. **R14** Note of 150:87479: "`recommended_prereq_missing` comes as a warning and is shown as a tip. One row per course. All semesters with too few ECTS are one row."
15. **R15** Notes D 106:67562, P 112:28858, D 106:49548, P 111:96284: "Make a copy" makes a sixth plan too. A copy is called "Copy of My HCAI plan" and opens.
    The Five plans notes drop "Start from this".
16. **R16** "Add my grade" shows only once the semester has started. D 106:46514, P 111:93676 are about autumn 2027: switch the row off ("Show my grade").
17. **R17** D 150:84957, P 150:78370: "Taking it now" stands on 02810, 38400 is Planned.
18. **R18** D 150:84254: toast ends at x 1360. **R24** D 106:5139 note: "Four places: the toast, Cmd Z, the Plans menu and the version history."
19. **R19** Share, no link made, D 106:60587, P 111:99836. Too big is its own case in the note: "This plan is too big for a link. Download it instead." and
    only the button "Download my plan".
20. **R20** Exam clash D 150:86730, 150:87479: "Their exams are at the same time. You can only sit one of them." No slot code in a sentence.
21. **R21** One name for one window: **"Edit plan"** (link in the head, line in the Plans menu, title). **R22** "Download my plan" everywhere.
    **R23** "Add course" everywhere for the add window (past semester: "Add a course you took").
22. **R25** D 106:65312, P 112:23047: "Try again" stands first on both.

Library, done already: Plan checks on the phone (words), Menu "Plan item" with "Show my grade", Plan head and Plans menu "Edit plan" and "Download my plan", Plan form
title, Timetable cell "Add course", Plans menu with a second group ("Show plans in this browser", for signed-in people). Phone parts now bend with the width:
run `settle()` first and look at the screens it names.

## Sentences the desktop uses now (23 Dec, second round done). The phone says the same
- **Share:** "Our server gets the plan without grades, makes the link and stores nothing."
- **Share, too big:** "This plan is too big for a link. Download it instead." Only the button "Download my plan".
- **Shared plan:** "The part after # is not sent when the page opens. The plan then goes to our server without grades to be checked. Nothing is stored."
- **Status:** "The status goes with the plan to the checks and into a shared link, the grade never does."
- **Grades:** "02 to 12 set Passed. 00 and −3 set Failed and the ECTS stop counting. The course then says Passed, 10 or Failed, 00. No grade leaves only Passed."
  And: "Add my grade shows only once the semester has started."
- **Offline banner:** "Your plan is safe on this device. The checks are from today 14:05 and run again with the connection. Share and Add to calendar need it too."
- **Offline note:** "Move, remove and status work and save in this browser. The week marks a slot with two courses itself. All other checks, exam clashes too, come from
  the server and stay as they were at the last connection, with the time. Searching needs the connection."
- **Offline, add course** (desktop 157:89867): title "Searching needs the connection", text "Move, remove and status work without it.", button "Try again".
  Beside the week: "You can add courses when you are online again."
- **Limits:** "One row for semesters with too few ECTS, another for too many. The limit is 5 ECTS away from ECTS per semester (Edit plan)."
- **Create a plan:** "An answer is needed. Another programme or exchange is an answer too. Bachelor’s programmes are in the list too. They have no degree rules yet,
  so the plan shows only the total."
- **Edit plan:** "Opens from Edit plan in the head and in the Plans menu. The same form as New plan, plus ECTS per semester, 20 to 35: the checks use it."
- **Exam clash:** "02517 and 02458. Their exams are at the same time. You can only sit one of them."
- **Plans menu:** "Make a copy makes Copy of My HCAI plan and opens it. With 5 plans, New plan, Import a plan and Make a copy open the message about 5 plans."
- **Undo:** "four places: the toast, Cmd Z, the Plans menu and the version history."
- **Everything a plan can hold** (desktop 150:84957): 02452 "Passed, 7", 02456 "Failed, 00", 02810 "Taking it now", 38400 planned: Autumn 2026 stays 15 ECTS, total 92.5, programme 32.5 of 50.
- Open: what the Saved tab shows without a connection (decided: the same list from this browser, without search; the add button works, the check comes later).
