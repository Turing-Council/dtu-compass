# Your page: "Planner", the phone screens
Read `docs/design/figma-work/figma/GUIDE.md` first and follow it. The desktop screens on the Figma page **"Planner"** are finished (sections "Desktop" and "Desktop states"). **Do not change them.** Look at them: your screens show the same plan, the same words and the same states, made simple for a phone. Add the sections **"Phone"** and **"Phone states"**. Route `/plan`, tab bar `tab: "Planner"`. All are **Launch** unless marked. Sources: `desktop` screens on the page, `briefs/planner.md` (facts, limits, words), `mobile.mjs` lines 28 to 39, code-inventory.md 1.6 and 1.7, `colour-src/png/` for the phone pictures.

## Decisions already taken
- The phone shows **one semester at a time**. The semester tabs are in the Plan head and stay on top while you scroll. A plan with more than four semesters scrolls the tabs sideways.
- Order on the page: Plan head, then the problem of this semester with its fixes (Check row, Kind Problem, Device Phone, in a white card), then the semester (`semOf("Autumn 2027", "clash", { phone: 1 })`), then the other checks (Plan checks, Device Phone).
- No dragging on the phone. A course moves with "…" → "Move to another semester".
- Windows are sheets from the bottom (`win("Sheet", …)` or the Sheet look of Menu, Share panel, Calendar panel, Plan form Device Phone). A long one (add courses) is 812 high, so a strip of the page stays visible.
- The timetable is its own page behind the link "Open timetable" (Top bar Back with `back: "Plan"`, compare, save and more off).
- Everything saves by itself; every change shows a toast with Undo, 16 above the tab bar.
- Facts and texts exactly as on the desktop screens. "Autumn 2027" is the semester with the clash. Fixed: 47.5 of 120, programme 37.5 of 50.

## Phone
1. **First visit**: Page head Phone "Study planner" with its text, buttons "Create a plan" and "Import a plan" full width, the quiet line, then "Example: Software Technology, first year" with one semester (Autumn, add off, no timetable link) and "Start from this".
2. **Create a plan**: Plan form New plan, Phone, over the first visit. 3. **New, empty plan**: "Add your first course. We check your plan as you go."
4. **Plan with a clash**. 5. **Fixed, with Undo**. 6. **Another semester**: Autumn 2026, teaching is over, January course planned, the warning "Autumn 2026 is 10 ECTS short" on top.
7. **Timetable, clash**: semester tabs (Tab look), Timetable Phone Morning, the fixes below. 8. **Timetable, all fits**: Autumn 2026.
9. **Add courses, search**: sheet "Add to Autumn 2027" with the week grid (short), search field, chips, Pick rows Phone (02805 and 02561 ticked, 02807, 02517, 02582), footer "2 selected, 1 clash", "Add 2 courses, 15 ECTS". 10. **Add courses, saved**. 11. **Add courses, nothing found**.

## Phone states
12. **Course actions** (Menu Sheet, Plan item). 13. **Move to** (Menu Sheet). 14. **Status** (Menu Sheet). 15. **Passed and failed courses** in Autumn 2026 (Plan item Passed, Failed with their notes, same courses as on the desktop screen Status if it shows them). 16. **Other fixes**: sheet with the three fixes of the timetable side card. 17. **Plans** (Menu Sheet). 18. **Edit plan** (Plan form Edit). 19. **Delete a plan** (Confirm, 358 wide). 20. **All parts of the degree** (sheet, four Part rows Phone; rule rows are After launch, leave them out). 21. **Share**: four crops, Off, On, Copied, Failed. 22. **Add to calendar**, and with nothing planned. Say in the notes where these two open from (the Plans menu or a "…"; look what the library Plan head Phone offers: if there is no button for Share and Calendar on the phone, report it under "Missing in the library" and show both sheets anyway).
23. **Programme without rules** (Plan head No rules, Phone). 24. **Last change not saved** (Banner Problem Phone with both actions). 25. **Offline**. 26. **Browser will not save**. 27. **Course data could not load**. 28. **Loading** (Skeleton Plan head and Semester, Device Phone). 29. **Five plans**. 30. **Version history** (sheet). 31. **Shared plan, view only** (Plan head Shared Phone, items without "…", no add rows, no tab selected). 32. **Import a plan**, 33. **Import, preview**, 34. **Import, text we cannot read**. 35. **Thesis** (sheet "Add to Spring 2028", radio rows 30, 32.5, 35 ECTS).
