# Your page: "Compare and saved"
Read `docs/design/figma-work/figma/GUIDE.md` first and follow it. Then build all screens below on the Figma page **"Compare and saved"**. Sources: code-inventory.md 1.5 and 1.2b (compare tray). There is no frozen design for these pages: you set it, in the same calm style as Home and Results on "Find courses".

Tags: Saved courses is **Launch** (kept in this browser, no account). Compare works in the app today; its new design is **Launch if there is time**: write that in the note.

## Compare (route `/compare?c=02451,02456`, header `here: "Compare"`)
The question the page answers: which of these should I take? So the difference must be seen at once. Order of the lines: **Can I take it** (When, Fits my plan, ECTS, Level, Language), **How hard is it** (Workload, Took more time than expected, Average grade, Pass rate, Grades), **What do students think** (Student rating, Learned a lot, Motivated, Useful feedback), **Exam** (Form, Aids, Examiner). Each group has a small heading row. Heads stay on top while you scroll (say so in the note). Under each group name the number of answers or grades where it matters, or use the note of Compare row ("Usual at DTU: 8.1").
Facts (workload, rating, average and pass rate come from `cellOf`):
| code | sign-ups | took more time | learned a lot | motivated | useful feedback | exam | aids | examiner |
|---|---|---|---|---|---|---|---|---|
| 02451 | 5,995 | 63% | 78% | 57% | 63% | Written | None | External |
| 02452 | 448 | 68% | 87% | 69% | 71% | Written | None | External |
| 02456 | 2,681 | 68% | 76% | 60% | 51% | Written and report | None | Internal |
| 02477 | 782 | 63% | 90% | 78% | 75% | Written | All aids | External |
| 34753 | 526 | 59% | 69% | 61% | 35% | Written and report | All aids | Internal |
| 02476 | 1,402 | 51% | 98% | 93% | 53% | Report | All aids | External |
Usual at DTU: average 8.1, pass rate 93%, rating 3.8, workload 3.4. Fits my plan (plan "My HCAI plan"): 02451 "Fits spring 2027", 02477 "Clash with nothing, spring 2027", say it simply: "Yes, spring 2027"; 02456 "In your plan"; 34753 "No, same time as 02452".
Desktop:
1. **Nothing chosen**: Page head "Compare courses", "Put up to 4 courses side by side."; a search field; four empty heads or one row of them; "From your saved courses" with 4 rows and an Add button each.
2. **One course**: 02451 and empty places; "Add one more to compare."
3. **Four courses**: 02451, 02456, 02477, 34753, all lines. A switch "Only show what differs" above the table. Link "Copy link to this comparison".
4. **Only what differs**: the same with the switch on and fewer lines.
5. **Courses that overlap**: 02451 and 02452, banner Warning "You only get ECTS for one of these", text "02451 and 02452 overlap." (two courses, two empty places).
6. **Missing data**: 02476 (pass or fail), 02820 (new, no data), 02456. Cells of kind Missing with words, never a zero.
7. **Adding a course**: the search open under the empty head, with 3 results.
8. **Some codes not found**: banner "No course 02999", the rest is shown.
Phone (two columns, the name of the line above): 9. nothing chosen; 10. two courses, all lines; 11. four chosen: two are shown, a row of chips on top says which two and lets you change them ("Showing 2 of 4"); 12. overlap banner.

## Saved courses (route `/saved`, header `here: "None"`, phone tab "Saved")
Desktop: 13. **List**: Page head "Saved courses", text "Kept in this browser. No account needed."; "8 courses", Sort menu; 4 × 2 cards with the bookmark filled; a quiet line on how to compare them (button "Compare" on the compare bar). 14. **Comparing from the list**: two cards chosen, Compare bar at the bottom of the window. 15. **Removed**: one card gone, toast "02561 removed from saved" with Undo. 16. **Empty**: Empty state "Nothing saved yet". 17. **This browser won't save**: banner Problem "This browser won't let us save", what to do. 18. **In your plan too**: do not draw a new screen; say in the note of 13 how a card shows it is planned.
Phone: 19. list; 20. empty; 21. removed with Undo above the tab bar; 22. the "…" or long press actions as Menu sheet.
