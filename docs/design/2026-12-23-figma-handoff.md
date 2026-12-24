# Figma handoff for the frontend overhaul (23 Dec 2026)

Working notes for getting our Figma file ready to be built in code. This file is the single list of what is
missing, what is done and what is still open. To write the code, read [the code handoff notes](2026-12-23-code-handoff.md).
To change the Figma file, read [`figma-work/README.md`](figma-work/README.md) (temporary).

- **Our file** (we own it, all work happens here). This repo is public, so its address is not written here: ask the team.
- **Team original** (view only, never edit). Seven pages: Home, Course, My Study Planner, Saved Courses, Compare,
  🎨 Components, Brand.
- **Launch scope**: every screen note in Figma starts with Launch, Launch if there is time, or After launch.

## Rules that must hold

1. Never change the team original. Never delete or overwrite earlier versions in our file, build beside them.
2. The base is the page "Colour direction": Outfit for headings, Inter for the rest, DTU red.
3. One job per colour. Red = press and "you are here". Blue = good and information. Orange = bad or heavy.
   Yellow = a warning you can live with, and stars. Grey = failed grades and secondary text.
   Colour never works alone, there is always a word or an icon.
4. Every repeated thing is one component with variants, and screens only use instances of it.
5. Colours, spacing, radius and type come from variables and styles, never typed in by hand.
6. Desktop first, phone simplified. No bouncing in any motion.

## TODO

- [x] Load context, open a session on our file
- [x] Read all seven pages of the team original
- [x] Inventory our file (3 pages) and the app (routes, states, components)
- [x] Gap list, double-checked by an independent subagent (below)
- [x] Foundations: semantic variables, spacing, radius, text and shadow styles with code names
- [x] Shared components (132 components, 67 icons)
- [x] Missing pages and states, built only from the components (298 screens, 27 more in Danish or on small screens, 44 in
      the dark theme, every one with a note)
- [x] Colour palettes page (5 palettes, light and dark)
- [x] Independent review and fixes (3 reviewers, 104 findings; then 4 fresh reviewers over all pages; then 2 more after the
      decisions, 67 findings; all repaired or decided)
- [x] App icons and share images
- [x] Pages Start here and Dark, click-through prototype (83 screens on a computer, 84 on a phone, 11 starting points)
- [x] Check at 320 px and 1024 px, check with Danish and long names
- [x] Code handoff notes, colour and size file, Danish words, map of all screens and parts
- [x] Clean up: page order, delete "zz Build tools", save a version ("Ready to build, with all decisions, 24 December 2026")

## Still open

- [x] Decisions taken on 23 December 2026, all in part 11 of the [code handoff notes](2026-12-23-code-handoff.md)
- [x] The decisions are in the Figma file: the Gimbal on Home, the donut in My plan, "Courses like these", new rows in the sort
      and course menus, two switches in Share, sign-in and assistant at launch, the thesis, the dark theme on all main screens,
      Danish copies, the click-through and the page Start here. Checked again by two helpers who built nothing of it
- [ ] A person checks the privacy text, the answer to "Does it track me?" and the words about shared links.
- [ ] Someone who speaks Danish reads [the Danish words](2026-12-23-danish-words.json).
- [ ] Try the click-through by hand and on a real phone. A script checked that every link leads somewhere and that every screen
      can be left again. Nobody has played it.
- [ ] Before the merge: delete `figma-work/`.

## What was missing (checked twice, 23 Dec 2026)

Both checks read all 18 frames of "Colour direction", the team original, the app and the spec.
In short: six happy-path screens looked good, but nothing could be built from them.

**Structure**
- [x] 0 components and 0 instances: every button, card and header was a loose copy with a generic layer name.
- [x] Variables had no code names. No spacing, radius, shadow, focus, motion, size or breakpoint tokens. No dark values.
- [x] No hover, focus, disabled or loading looks, no named icons, no phone type styles.
- [x] Five different shapes of "a course", five styles of week grid, three styles of tabs.

**Pages that did not exist** (desktop and phone)
- [x] Compare: empty, one course, two to four courses, missing data
- [x] Saved courses with a list
- [x] Course tabs: student evaluations, prerequisites, official description
- [x] Course that is new, pass or fail, has hidden grades, is discontinued, or is shown for an old year
- [x] Search window (⌘K), all filters, filters that leave nothing
- [x] Planner: first visit, short create-plan window, empty plan, programme without rules, more than 4 semesters
- [x] Add-to-plan picker, plan menu, move, status, share, shared view, import, calendar, version history
- [x] Save failed, offline, storage warning, could not load
- [x] About, how it's calculated, FAQ, privacy, help, data, connect your AI
- [x] Not found, course not found, site unavailable, report a data problem
- [x] Sign-in, account, my plans, approvals, assistant (built in the app today, listed as "after launch")
- [x] Phone: timetable, share, calendar, language switch, every info page
- [x] Dark theme, other colour palettes, start page for developers

**Drawn, but the data cannot do it** (decision taken in the new screens)

| Problem | Decision |
|---|---|
| Footer said everything was updated 21 December, grades and evaluations are from 29 November | One date per source |
| "Where it fits" showed three named groups, 02451 only has one free-text hint | Show DTU's own text, and a list only when the data has course codes |
| "4 hours" and "to pass" only exist inside free text | One row with DTU's exam text, no invented fields |
| "You learn a lot, but…" has no rule and cannot be written for 1,761 courses | A line built from the tags: "Heavier than usual. Lower grades than usual." |
| "4 passed" checks: the app only returns problems | Count problems, warnings and tips. With none: "No problems found" |
| High, Low, Heavy and "Usual at DTU" have no numbers behind them in the backend | Keep, and list the backend work in the notes |
| Tiles had no sample size | Every tile, chart and list says how many answers or grades |
| Failed and passed bars differed only by colour | Failed bars are hollow, passed bars are solid |
| Evening slot (18–22) missing from four of five grids | One week grid component, evening row shows when it is used |
| Course page had 4 tabs on desktop and 3 on phone | The same 4 tabs on both |
| Shortened names with no field behind them | Always the official name, cut with "…" |
| Cards lost "add to plan" and "compare" | A "…" menu next to the bookmark, and a compare bar at the bottom |
