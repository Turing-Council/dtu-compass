# Your page: "Course page" (105:12724), 27 screens. Fix what the review found, use the shared parts
Read `docs/design/figma-work/figma/GUIDE.md` first and follow it (section 4 "Shared parts for whole blocks" and section 6). The facts for the courses are in `briefs/course.md`; where the two disagree, this file wins. The screens are good: you fix and complete them. The library changed since they were made, so look at every screen once.

**Already done, do not do again:** the side card on every desktop screen is the part Fact card, the grades and workload cards are the parts Grades card and Workload card (desktop and phone).

## A. Swap the last hand-drawn copies for the shared parts (`X.swap`)
1. Phone, part **Fact section**, Device=Phone: 106:81456 and 106:85370 (Teaching), 106:82686 (Exam: Form "Written", Aids "None", Grading "7-step scale, external examiner"; the row "To pass" goes), 106:82719 (Teachers: every name is its own link), 106:82827 (Sources), 106:82878 (Report).
2. **Prerequisite group**: desktop 106:64583 holds Linear algebra and calculus (01001 to 01005), Statistics (02402, 02403, "You passed 02402"), Python (02002, 02101, 02102, 02525, 02631, 02632, 02633, 02692, "You passed 02002"); the parents of 106:71013 and 106:71029 (Mathematics, Programming); phone: the parents of 106:82313, 106:82335, 106:82351, 106:83692, 106:83708.
3. **On this page**: 106:65117. 4. **Window**: 106:77648, 106:78250 (Report a problem): the frame of the window becomes `win("Modal", …)`, its content stays the same parts inside the slot.

## B. Fix
5. **No field holds the exam length.** "4 hours" and "to pass" must be nowhere on the page, also not in rows, notes and phone summaries ("Exam and teachers, written, no aids").
6. **Add to plan, choose** 106:70168 and phone 106:82900: the example plan holds 02452, which overlaps with 02451. So these two screens become the page of **02477 Bayesian machine learning** (spring, Mon 13 to 17, MSc, 5 ECTS; numbers from courses.json and the helpers; only the visible top of the page has to change), with the window State=Choose (its default is 02477). Add one new screen each for desktop and phone, **Add to plan, overlaps with your plan**: 02451 with the window State=Overlap.
7. **Teacher names** are links to `/search?teacher=…`: say it in the note of Overview (desktop and phone).
8. **Similar courses** on Overview: no 02452 (it overlaps). Order: 02477, 02463, 02582, 02460.
9. Phone **Overview** 106:80905: add the row "Similar courses" after the others; every row that opens something is at least 44 high.
10. **Pass or fail course** 106:73533: all numbers are those of 02476 (What students say: `Course: "02476"` on the answer rows; 218 answers; learned a lot 98%, motivated 93%, useful feedback 53%). Nothing of 02451 may be left.
11. **Few grades** 106:75099: under 30 grades both tiles (average, pass rate) say "Small sample".
12. **Official description** 106:64881 and phone 106:82495: every cut text ends after the same number of lines (desktop 6, phone 4) with "Read more".
13. One name each: "DTU recommends before" and "What it opens". On all tabs and rows the same.
14. **Report a problem** 106:77107: opens empty (nothing chosen, "0 of 4,096", main button on). Then draw the states as windows side by side in one screen "Report a problem, when it goes wrong" (the page behind is not needed, 1440 × 900 on surface/page): *Choose what is wrong.* (nothing chosen, message under the choices); *The note is too long. Shorten it.* ("4,310 of 4,096"); *Sending…* (button State=Loading); *Too many reports from this network. Try again in 5 minutes.*; *We couldn't send the report. Your text is still here. Try again in a moment.* Privacy line: "Anonymous. We send the course code, what you picked and your note, nothing else."
15. Notes: every note starts with the launch tag, then the address. The new tabs are `/course/02451/evaluations`, `/prerequisites`, `/official`; an old year is `/course/02451/2024-2025`.

## C. Add (desktop states, phone states)
16. **Saved and in compare** (desktop and phone, "Launch if there is time"): the head with both buttons pressed: bookmark filled "Saved", "In compare" with a check. Desktop: the Compare bar with two courses at the bottom of the window. Phone: no bar, because Add to plan sits there; a toast "02451 added, 2 of 4" with the action "Compare". Note: pressing again takes it out; a fifth course gives the toast "You can compare 4 courses at a time. Take one out first."; Save works at once and is kept in this browser.
17. **Menus open** (desktop): one screen, 1440 × 900 or a crop, with the year menu open under the year (2026–2027 now, then the older years) and a second one with the terms menu open in the Grades card. Use the Menu part (Of: "Term") with the right words.
18. **What a word means** (desktop): the Info popover open at the tile Workload, and the Tooltip on "Small sample"; true words from `web/lib/methodology.ts` and `web/lib/i18n.ts`, made short.
19. **Phone states**: No longer offered (02450), You have an overlapping course (banner, 02451), Hidden grades. For the other states that are drawn on the desktop only, add one line to the desktop note: "Phone: same words, one column."

## D. Finish
Run `settle()`, look at every screen, and check: no old words, nothing cut, one red main button per screen, sheets at the bottom edge. If a finding is wrong or already done, say so in your answer and change nothing.
