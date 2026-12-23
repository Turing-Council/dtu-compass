# Findings of the last check, with a decision for each

Four reviewers looked at all pages. Checked against the code before a decision was made.
Tick a line when it is done in Figma **and** its note. "H" means it also goes into `docs/design/2026-12-23-code-handoff.md`.

## Course page
- [x] C1 Blocker. Group names on Prerequisites are ours, not DTU's. Decision: no names. Each group is one line, "One of these" and its
      codes, the tag "You passed 02402" at the end. Overview shows the same lines. The server skips the groups because the word "or" comes
      later in the sentence (`domain/prereqs.py:_parse_sentence`). H: read the codes in front of a text; keep DTU's order of the pieces.
      Screens 106:64321, 106:82094, 106:70743, 106:83468, 106:14319, 106:74595.
- [x] C2 Few grades 106:75099: Workload card "Too few answers to show". 106:75099, 106:75534, 150:72084: Similar courses or a rule.
- [x] C3 Words for empty tabs in the notes: no answers, no prerequisites, a card that failed to load.
- [x] C4 Pass or fail course 106:73533: Similar courses 62T22, 02214, 02461, 62421.
- [x] C5 Footer on 106:75099, 157:91035, 106:75534.
- [x] C6 Saved / In compare: the name changes, so no `aria-pressed` on these two. Icon buttons keep one name and have it. H.
- [x] C7 One wording: "You must have one of these first", "DTU recommends before".
- [x] C8 Note 150:83240: the … menu has no Add to plan. Note 157:93230: "… menu on the phone". Note 157:93234: name the screen.

## Find courses
- [x] F1 111:61128, 111:62104: dark Compare button in the bar, like on the course page.
- [x] F2 Workload filter: the note says the rounded number is compared, the server compares the raw one.
- [x] F3 More like a course 111:66991, 140:49697: one page size, one line, how many "Show more" adds.
- [x] F4 Results, phone 99:9153: end of the list. F5 "Tap a free slot" becomes "Choose a free time to see only courses then."
- [x] F6 Help and Privacy in one order in both menus.

## Planner
- [x] P1 Words for checks that run or fail while online (notes 106:4481, 111:77604).
- [x] P2 Offline, add course 157:93646, 157:89867: nothing can be added. P3 Thesis note 106:31212 starts like the phone one.
- [x] P4 First visit 106:2733, 111:76500: the example is `web/lib/example-plan.json` (9 courses, 60 ECTS).
- [x] P5 Share windows (8): "They see which courses you passed or failed, but never your grades." Goes when `SHR-01` is followed. H.
- [x] P6 "Your grades are not in the file." in four banners and the note of Plans 111:96284.
- [x] P7 Fix buttons name the course: "Move 02561 to autumn 2028" (27 places), "Move 02458 …", "Move 02476 …", "Move 01001 …".
- [x] P8 Import: open the PDF, select all, copy, paste. "Choose a plan file". Words for a PDF.
- [x] P9 Delete a plan: gone for good, so `plans-deleted` is no longer written and is emptied. H.
- [x] P10 Status, phone 111:94737: draw 02810 in autumn 2026. Before a semester starts only Planned can be chosen.
- [x] P11 Calendar notes: three cases without words. P12 An empty last semester goes away.
- [x] P13 "Only you can see your grades" under the title of the grade menu.
- [x] P14 Shared plan, phone 112:29927: Planner tab marked, "Grades are never shared". P15 "25 or more is fine."
- [x] P16 Moved back to a later semester: Planned again. P17 Toast words on the phone. P18 Import preview: text fills the row.

## Compare, Info pages, small pages
- [x] I1 Privacy (4 points): link holds passed and failed; what our server gets and why; search words and Cloudflare; what is kept here.
- [x] I2 Note 111:45076: ChatGPT has its own steps. I3 Something broke 111:64108: "Something went wrong. Nothing is wrong on your side."
- [x] I4 Page not found, phone 111:69752: the field of the phone home page. I5 How it's calculated: note on the limits.
- [x] K1 Compare note: which rows wait for the server ("Fits my plan", "In short"). H. K2 Saved, comparing: what × does.
- [x] S1 320 px chips wrap (164:16151). S2 Start here: Rules (numbers, motion), table (when, phone). S3 Notes Dark phone, Danish results.
- [x] S4 "Fits my week" and "Fits my plan": one name each, one meaning.

## Account and assistant, library, tokens
- [x] A1 Gap. Share, stop sharing 151:23814, 151:23837: an account plan is meant to open at `/s/{slug}` (`SHR-02`, `SHR-08`). There is no such
      page, no tool that reads a shared account plan, and `set_sharing` and `get_plan` do not return the slug. After launch. H: backend row.
- [x] A2 Code text (addresses, commands, formulas, tokens) stays in the mono font. H part 3 and 4, token `--text-code` 13/20.
- [x] A3 Token file: page edge 32 px from 1024 to 1279, 80 from 1280 (no 40 px step). A4 Header 72 px from 1024, not from 768. Top bar 74:1101 "below 1024 px".
- [x] A5 Code names of the size variables: `--text-card-title`, `--text-control`, `--text-control-lg`. A6 H: line 42 "today … becomes #FFFFFF", cards 12 px corners.
- [x] A7 Board notes on Components: copy each description again (35 of 132 differ).
- [x] A8 Approval card 95:5186: "Hold to approve" is white in every state; the sentence of the screens. A9 "until you say yes, here or in the chat" (ADR-013).
- [x] A10 Share, stop sharing: a line when grades are shared, with "Hide my grades". A11 It shows your name, link to Account.
- [x] A12 Note 151:61327: a copy keeps your grades and stands first. A13 114:3196: the newest change stands first.
- [x] A14 The assistant is on course, search and plan. Add `/plans` as new. H.
- [x] A15 One note on the phone: which part each window and message uses. A16 Menu when signed in: footer has the info links.
- [x] A17 Approvals, phone: card "What needs your yes". A18 Settings row: a real switch. A19 Plan row: the real menu.
- [x] A20 Palettes: Evergreen, Plum words; "I’ve taken them". A21 Sample property: one name.
