# Figma handoff for the frontend overhaul (23 Dec 2026)

Working notes for getting our Figma file ready to be built in code. This file is the single list of what is
missing, what is done and what is still open. If a session loses its context, start here, then read
[`figma-work/README.md`](figma-work/README.md) (temporary: how to work on the file, every open finding, next steps).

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
- [x] Shared components (118 components, 64 icons)
- [x] Missing pages and states, built only from the components (227 screens)
- [x] Colour palettes page (5 palettes, light and dark)
- [ ] Independent review and fixes (review done: 3 reviewers, 104 findings; fixes: shared components in progress, screens not started)
- [ ] App icons and share images
- [ ] Pages Start here and Dark, click-through prototype
- [ ] Check at 320 px, check with Danish and long names
- [ ] Code handoff notes (file map done: 2026-12-23-figma-map.md)
- [ ] Clean up: page order, delete "zz Build tools", save a version

## Fix list after the review

Library: one-handle sliders and more filters, menus Grade, Plan row, Sort saved and Duplicate, plan item "Taking it now",
progress with a failed course and with the thesis, "See all" on desktop, Add to plan with an overlap, small sample on
cards, calendar panel (only weekly teaching, from the tool export_plan), programme list, ECTS per semester in Edit plan.
Screens: compare on the phone (add a course, only what differs), pressed Compare and Save, phone course page states,
five semesters with a thesis, my grade, phone sheets for a warning and a tip, storage line after the first plan,
one ECTS row in the checks, semesters that are over stay open, offline, notes for shared links (/plan/import#v1…).
After launch pages: plan menus while signed in, stop sharing, signed out while planning, privacy text on the assistant.

## What was missing (checked twice, 23 Dec 2026)

Both checks read all 18 frames of "Colour direction", the team original, the app and the spec.
In short: six happy-path screens looked good, but nothing could be built from them.

**Structure**
- [ ] 0 components and 0 instances: every button, card and header was a loose copy with a generic layer name.
- [ ] Variables had no code names. No spacing, radius, shadow, focus, motion, size or breakpoint tokens. No dark values.
- [ ] No hover, focus, disabled or loading looks, no named icons, no phone type styles.
- [ ] Five different shapes of "a course", five styles of week grid, three styles of tabs.

**Pages that did not exist** (desktop and phone)
- [ ] Compare: empty, one course, two to four courses, missing data
- [ ] Saved courses with a list
- [ ] Course tabs: student evaluations, prerequisites, official description
- [ ] Course that is new, pass or fail, has hidden grades, is discontinued, or is shown for an old year
- [ ] Search window (⌘K), all filters, filters that leave nothing
- [ ] Planner: first visit, short create-plan window, empty plan, programme without rules, more than 4 semesters
- [ ] Add-to-plan picker, plan menu, move, status, share, shared view, import, calendar, version history
- [ ] Save failed, offline, storage warning, could not load
- [ ] About, how it's calculated, FAQ, privacy, help, data, connect your AI
- [ ] Not found, course not found, site unavailable, report a data problem
- [ ] Sign-in, account, my plans, approvals, assistant (built in the app today, listed as "after launch")
- [ ] Phone: timetable, share, calendar, language switch, every info page
- [ ] Dark theme, other colour palettes, start page for developers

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
