# Your page: "Compare and saved" (106:499), 23 screens. Fix what the review found, use the shared parts
Read `docs/design/figma-work/figma/GUIDE.md` first and follow it (section 4 "Shared parts for whole blocks" and section 6). The facts are in `briefs/compare.md`; where the two disagree, this file wins. The screens are good: you fix and complete them. The library changed since they were made, so look at every screen once.

## A. Swap the hand-drawn copies for the shared parts (`X.swap`)
1. The 40 frames "Group name" → **Compare row** `Kind: "Group"` (desktop 1280 wide, phone 358). Its words are the plain text layer "Label".
2. Rows with an Add button → **Course row** with "Show add": desktop 106:32114, 106:32146, 106:32182 and a fourth one in 106:32108; phone 106:43211, 106:43273, 106:43327, 106:43387.
3. **Switch row**: 106:32390, 106:35148 (with the detail line), 106:36055, 106:37093, 106:39293.

## B. Fix
4. **Blocker.** Phone 106:43469 and 106:55155: there is no way to add a third or fourth course, and no "Only show what differs". Put the Switch row "Only show what differs" under the heads, and a full-width button "Add a course" under the chips or heads (hidden when four are chosen).
5. Compare with four courses 106:32293 and 106:35051, line "Fits my plan": the plan is "My HCAI plan", which holds 02452. 02451 "Overlaps with 02452" (you get ECTS for one of them). 02477 "Yes, spring 2027". 02456 "In your plan". 34753 runs Tue 13 to 17 in autumn: autumn 2026 is over, autumn 2027 is free then: "Yes, autumn 2027". The note says which semesters are checked: the ones that still come, and only those where the course is taught.
6. The row "Grades based on" shows sign-ups: call it "Sign-ups".
7. Note of **Nothing chosen** 106:31910: the page shows the codes in the address. Without codes it opens the ones kept in this browser. A link from someone else does not change what you keep, until you add or take out a course here.
8. Phone: the link is called "Share this comparison" (the phone's own share window), desktop "Copy link to this comparison"; the note says what confirms the copy: the button says "Copied" for 2 seconds and it is read out.
9. **Saved, comparing** 106:41300: chosen cards say "Chosen" (`status`). The note says the same as everywhere: a fifth course gives the toast "You can compare 4 courses at a time. Take one out first."; nothing is switched off.
10. **When the browser will not save** on Compare: one sentence in the notes: the codes stay in the address, so the page still works; only the bar is empty next time.
11. Fewer than 30 answers or grades: the word is "Small sample", in cells and cards.
12. Compare is "Launch if there is time", Saved is "Launch": every note starts with its tag, then the address (`/compare?c=02451,02456,02477,34753`, only what differs: `&differs=1`; `/saved`).

## C. Add
13. **Sort menu, saved** (desktop and phone): Menu `Of: "Sort saved"` open under the sort button (Popover) and as a sheet.
14. Phone **One course** and phone **Adding a course** (the search as a sheet over the page, three results, the ones already chosen say "Chosen"). Phone **Saved, comparing** if it is not there yet.
15. For states drawn on the desktop only, add one line to the desktop note: "Phone: same words, one column."

## D. Finish
Run `settle()`, look at every screen, and check: heads and cells stand in the same columns, words match the numbers (Heavy, Low …), nothing cut, sheets at the bottom edge. If a finding is wrong or already done, say so in your answer and change nothing.
