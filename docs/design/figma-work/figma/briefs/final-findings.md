# Findings of the last check, with a decision for each

Three reviewers looked at all screens except Account and assistant (a fourth looks at that page, the library, icons and palettes).
Tick a line when it is done in Figma **and** its note. "H" means it also goes into `docs/design/2026-12-23-code-handoff.md`.

## Course page
- [ ] C1 Blocker. Group names on Prerequisites are ours, not DTU's. Decision: no names. Each group is one line, "One of these" and its
      codes, the tag "You passed 02402" at the end. Overview shows the same lines. The server skips the groups because the word "or" comes
      later in the sentence (`domain/prereqs.py:_parse_sentence`). H: read the codes in front of a text; keep DTU's order of the pieces.
      Screens 106:64321, 106:82094, 106:70743, 106:83468, 106:14319, 106:74595.
- [ ] C2 Few grades 106:75099: Workload card "Too few answers to show". 106:75099, 106:75534, 150:72084: Similar courses or a rule.
- [ ] C3 Words for empty tabs in the notes: no answers, no prerequisites, a card that failed to load.
- [ ] C4 Pass or fail course 106:73533: Similar courses 62T22, 02214, 02461, 62421.
- [ ] C5 Footer on 106:75099, 157:91035, 106:75534.
- [ ] C6 Saved / In compare: the name changes, so no `aria-pressed` on these two. Icon buttons keep one name and have it. H.
- [ ] C7 One wording: "You must have one of these first", "DTU recommends before".
- [ ] C8 Note 150:83240: the … menu has no Add to plan. Note 157:93230: "… menu on the phone". Note 157:93234: name the screen.

## Find courses
- [ ] F1 111:61128, 111:62104: dark Compare button in the bar, like on the course page.
- [ ] F2 Workload filter: the note says the rounded number is compared, the server compares the raw one.
- [ ] F3 More like a course 111:66991, 140:49697: one page size, one line, how many "Show more" adds.
- [ ] F4 Results, phone 99:9153: end of the list. F5 "Tap a free slot" becomes "Choose a free time to see only courses then."
- [ ] F6 Help and Privacy in one order in both menus.

## Planner
- [ ] P1 Words for checks that run or fail while online (notes 106:4481, 111:77604).
- [ ] P2 Offline, add course 157:93646, 157:89867: nothing can be added. P3 Thesis note 106:31212 starts like the phone one.
- [ ] P4 First visit 106:2733, 111:76500: the example is `web/lib/example-plan.json` (9 courses, 60 ECTS).
- [ ] P5 Share windows (8): "They see which courses you passed or failed, but never your grades." Goes when `SHR-01` is followed. H.
- [ ] P6 "Your grades are not in the file." in four banners and the note of Plans 111:96284.
- [ ] P7 Fix buttons name the course: "Move 02561 to autumn 2028" (27 places), "Move 02458 …", "Move 02476 …", "Move 01001 …".
- [ ] P8 Import: open the PDF, select all, copy, paste. "Choose a plan file". Words for a PDF.
- [ ] P9 Delete a plan: gone for good, so `plans-deleted` is no longer written and is emptied. H.
- [ ] P10 Status, phone 111:94737: draw 02810 in autumn 2026. Before a semester starts only Planned can be chosen.
- [ ] P11 Calendar notes: three cases without words. P12 An empty last semester goes away.
- [ ] P13 "Only you can see your grades" under the title of the grade menu.
- [ ] P14 Shared plan, phone 112:29927: Planner tab marked, "Grades are never shared". P15 "25 or more is fine."
- [ ] P16 Moved back to a later semester: Planned again. P17 Toast words on the phone. P18 Import preview: text fills the row.

## Compare, Info pages, small pages
- [ ] I1 Privacy (4 points): link holds passed and failed; what our server gets and why; search words and Cloudflare; what is kept here.
- [ ] I2 Note 111:45076: ChatGPT has its own steps. I3 Something broke 111:64108: "Something went wrong. Nothing is wrong on your side."
- [ ] I4 Page not found, phone 111:69752: the field of the phone home page. I5 How it's calculated: note on the limits.
- [ ] K1 Compare note: which rows wait for the server ("Fits my plan", "In short"). H. K2 Saved, comparing: what × does.
- [ ] S1 320 px chips wrap (164:16151). S2 Start here: Rules (numbers, motion), table (when, phone). S3 Notes Dark phone, Danish results.
- [ ] S4 "Fits my week" and "Fits my plan": one name each, one meaning.
