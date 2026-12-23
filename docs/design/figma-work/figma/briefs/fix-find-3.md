# Find courses, third round: true numbers for the example searches

Checked with `search_courses` (mode `submit`, release 5, data of 21 December 2026). The drawn "10 courses" for
"machine learning in spring" is wrong: the server finds **41**. The drawn numbers for "robot" are wrong too.

## A. "machine learning" with Spring on: 41 courses

Numbers with Spring on: Bachelor (BSc) 12, Master (MSc) 24, Diploma (BEng) 5, PhD 0 (stays grey).

Order of the first twelve (equal matches: most students first, see the note below):
02451, 02477, 02460 / 02463, 02195, 30760 / 62533, 02322, 02501 / 02465, 02510, 34766.

Two cards are new:
- 02322 Machine oriented programming, 5 ECTS, "Spring · Thu 13–17 · BEng", rating 3.3 (151), workload Normal, average 4.5 Low,
  64% pass. Its grade bars are in the library now (`Course=02322`).
- 34766 Robotic Manipulation: Perception, Planning, Control and Learning, 5 ECTS, "Spring · Mon 13–17 · MSc", no grades and no
  answers yet: `card("34766")`, the look for a new course.

1. Results 99:7498 and every other desktop screen with the ten cards behind it (Sort menu 111:42714, Course menu 111:43799, Two
   courses to compare 111:61128, A fifth course to compare 111:62104, A filter we do not know 111:68390): "41 courses", the level
   numbers above, twelve cards in this order (four full rows). Results also gets the part List end under the cards: "Showing 24 of
   41 courses", button "Show 17 more". Note of Results: add "24 courses a page. Only the first 12 are drawn. Equal matches: the
   course with the most students first." The Sort menu, Course menu and Compare screens keep what is open on top of them.
   Watch what belongs to a card: the open menu of Course menu, the pressed bookmarks, the courses that are in the compare bar.
2. Phone: Results 99:9153, Filters 111:71128 (also the button: "Show 41 courses"), Sort 111:71977, Course actions 111:73093, Two
   courses to compare 111:73726, Site menu 111:74298, Language 111:74947: "41 courses", the numbers behind Level. The five cards
   that are drawn are the first five of the order, so they stay.
3. Suggestions while typing: "Show all 41 results" in 99:6412 and 111:39241 and wherever the phone says it. The rows stay. Notes:
   a screen reader hears "41 results" (111:39240, 111:70361).

## B. "Many filters on" 111:60242 and phone 140:49193: 7 courses

Spring, Master (MSc), 01 and 02 Compute. Numbers behind Level: BSc 4, MSc 7, BEng 1, PhD 0. Order:
02477, 02460, 02195, 02501, 02510, 01325, 01622. Two cards are new, take the numbers from `get_courses(detail="stats")`:
- 01325 Mathematics 4: Analysis - a Toolbox in Physics and Engineering (Spring · Mon 8–12 · MSc),
- 01622 Advanced Dynamical Systems: Applications in Science and Engineering (Spring · Fri 13–17 · MSc).
Their grade bars are in the library (`Course=01325`, `Course=01622`). "Diploma (BEng) 1" is not grey any more. Note: a screen
reader hears "7 courses". Phone: the first five cards stay, the count changes.

## C. "Filters leave nothing" 111:63499 and phone 111:75806: other words

"robot" finds courses with these filters. Use **"cryptography"**: with Spring and Light workload nothing. Buttons, fewest changes
first, only choices that give a course, three at most:
"Without Light workload: 6 courses" · "Without Spring: 3 courses" · "Without Spring and Light workload: 19 courses".
Address in the notes: `/search?q=cryptography&period=spring&workload_max=3.1`.

## D. Check at the end

No text on the page says "10 courses", "10 results" or "robot" any more, except where it is about something else ("That's all 10
courses" is only in the library). Look at every changed screen.
