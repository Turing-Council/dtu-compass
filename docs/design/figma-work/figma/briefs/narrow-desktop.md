# 1024 px: five screens in the narrow desktop width

Page "Danish and small screens" (id 150:83245), new section "1024 px wide" (to the right of or under the sections that are there,
80 px away, nothing may overlap). Only this section is yours.

Why: 1024 to 1279 px uses the desktop layout with 32 px of space on each side, so the content is 960 px wide (on 1440 it is 1280).
Developers must see what gives way. Nothing is dropped, nothing scrolls sideways, no word is cut or broken.

Copy with `X.copy(id, name, section)` in one script, change it in the next one. Never change the original.

| Copy of | Name | What changes |
|---|---|---|
| 106:14319 Overview (Course page) | Course page, 1024 px | main column 640, fact card 296, gap 24. The four number tiles stand 2 by 2. "Where it fits" stays in two columns if the names fit, else one |
| 106:4481 Plan with a clash (Planner) | Planner, 1024 px | semesters 2 by 2, gap 16, both cards of a row are as high as the higher one. Plan head: the degree parts wrap under the ECTS number. Plan checks: the text wraps, the buttons stay on the right |
| 106:32293 Compare, 4 courses | Compare, 1024 px | first column 160, four course columns of 200. Course names wrap, the buttons under the names stand on one line at the bottom |
| 99:5581 Home | Home, 1024 px | the big compass stays next to the text, but smaller: keep its shape, take the largest size that leaves the headline and the search field at least 440 px. Course cards three in a row, so 6 or 9 cards |
| 99:7498 Results | Results, 1024 px | filters 256, cards two in a row |

Home and Results are being changed by another helper right now. Do them last. Results must say "41 courses" before you copy it. If
it does not, do the other four, then stop and tell me.

How:
1. The frame gets 1024 px, header, footer and page heads get 32 px left and right instead of 80. These are properties of the copies
   (padding), never of the library. If a part does not let you change its padding, say so.
2. Parts that have a fixed width get "fill". Run `settle()` at the end, then look at every screen. Look closely at: the header (logo,
   menu, search field, Saved, DA, person must fit without touching), tiles, the week, the tables, the footer.
3. If something cannot work at 960 px, do not invent a new look: say what and why.
4. The note above each screen has at most three lines: "Launch · 1024 to 1279 px", then what is different from the wide screen, one
   sentence for each change, and the rule for it in numbers ("Number tiles: four in a row from 800 px of space, two from 330 px, else
   one").
