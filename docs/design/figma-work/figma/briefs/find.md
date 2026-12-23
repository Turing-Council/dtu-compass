# Your page: "Find courses" (the rest)
Read `docs/design/figma-work/figma/GUIDE.md` first and follow it. The Figma page **"Find courses"** already has five finished screens (Desktop: Home, "Home, while typing", Results; Phone: Home, Results). They are your example. **Do not change them**, except for step 0. Add the screens below. All are **Launch** unless marked. Sources: code-inventory.md 1.1, 1.2, 1.17 and part 3; `desktop.mjs` lines 1 to 35 and 124 to 135; `mobile.mjs` lines 8 to 16.

## Decisions already taken
- Home and results are one idea: the same search field, the same cards. Home `/`, results `/search?q=…`.
- On Home and Results the search field is on the page (header with `search: "No"`). On every other page the header field, or ⌘K / Ctrl K, opens the **search window** over the page.
- Black button "All filters" on Home goes to `/search` with the filter column. The four chips open small menus.
- A search is read as words plus filters: "machine learning in spring" becomes the words and the filter Spring ("Understood as"). Filters are in the address.
- Cards: bookmark saves at once (count in the header changes). "…" opens the Course menu.
- Course menu → Compare puts the course on the Compare bar at the bottom of the window. At most 4.
- Long lists end with the part **List end** ("Showing 24 of 1,761 courses", "Show 24 more").

## Facts
- `HITS` are the ten real results for "machine learning in spring". Cards can only be drawn for the codes named in the error text of `card()`; the phone card can show any course in `C`.
- Counts from courses.json: "robot" 10 courses, in spring 7 (27029, 34755, 34760, 34763, 34766, 34792, 62811), with a light workload 0. MSc 800, BSc 376, BEng 413, PhD 172. Autumn 734, spring 631, January 149, June 152. Compute any other number you show from courses.json (columns: code, title, ects, level, dept, periods, slots, average, pass, rating, workload, votes, students). Light is a shown workload up to 3.1, heavy from 3.7. If you show teachers, look them up with the tool `mcp__44f9fc08-088d-4958-b46c-45d94f81a42a__search_courses` (load it with ToolSearch).

## 0. Existing screens
Home, desktop and phone: add `List end` under the cards (button text "Show all 1,761 courses", plain text "Showing 8 of 1,761 courses", on the phone "Showing 4 of 1,761 courses"), and add to the desktop note: "The eight courses are examples, the real ones come from the order Most taken." Take a screenshot to see that nothing else moved.

## Desktop states (section "Desktop states")
1. **Search window, nothing typed**: over the Saved courses or a course page in the background (keep the background simple, for example `desk(..., { here: "Planner", h: 900 }, Page head)` or a head with a few cards). Window 640 wide, 96 from the top, centred: Search field large with focus, Search panel "Nothing typed" under it, key hints (↑ ↓ to move, Enter to open, Esc to close) if the library has them. 2. **Search window, results**. 3. **Search window, nothing found**.
4. **Filter menu open** on Home under the chip "Day and time" (Filter menu Day and time), chip in its Focus or On state. 5. The same for "Workload".
6. **Sort menu open** on Results. 7. **Course menu open** on a card on Results.
8. **Many filters on**: Results with More filters open: Spring, Master (MSc), and one more from the open part; the chips above the cards name every filter, each with a cross, and "Clear filters". Real count and real cards.
9. **Two courses to compare**: Results with the Compare bar at the bottom. 10. **A fifth course**: Compare bar with 4 and the toast "You can compare up to 4 courses. Take one out first."
11. **No match**: "quantum knitting" (see Empty state and the texts in the Search panel). 12. **Filters leave nothing**: "robot", Spring, Light workload: "No course matches all of this", then rows that say what helps: "Without Light workload: 7 courses", "Without Spring and Light workload: 10 courses", each one a button. The filter column stays.
13. **Loading** (head and filters stay, skeleton cards, "Searching…"). 14. **Could not load**: "We couldn't load the courses", "This is on our side and usually takes less than a minute.", "Try again".
15. **A long list**: the lower part of `/search` with no words: three rows of cards, List end More. In the note: Loading, Problem and End.
16. **More like a course**: `/search?like=02451`, heading "More like 02451", chip "Like 02451", 02452 02477 02463 02582 and other real similar ones, no sort menu. The link "More like this" on the course page leads here. 17. **Taught by one teacher**: `/search?teacher=…`, chip with the teacher's name, real courses.
18. **A filter in the address that we do not know**: banner Warning "One filter in this link is not valid", "We left it out.", results under it.

## Phone (section "Phone") and "Phone states"
19. **Search, nothing typed**: Home hero Search state on top, Search panel content below, the keyboard area left empty and grey with the word "Keyboard" if you need it to show the free height (520). 20. **Search while typing**: 5 rows. 21. **Nothing found**.
22. **Filters**: Sheet with Filter panel Phone, main button "Show 10 courses", link "Clear". 23. **Sort**: Sheet. 24. **Filters leave nothing**. 25. **No match**. 26. **Loading**. 27. **Could not load**. 28. **Course actions** ("…"): Menu Sheet Course. 29. **Compare bar** with 2 courses above the tab bar. 30. **Site menu** (☰): Sheet "Menu" with Compare, Language (English), Theme (**After launch**, say it in the note), About, How it's calculated, Questions and answers, Privacy, Help, Connect your AI, Source on GitHub. 31. **Language**: Menu Sheet Language.
