# Your page: "Info pages" (111:27773), 23 screens. Fix what the review found, use the shared parts
Read `docs/design/figma-work/figma/GUIDE.md` first and follow it (section 4 "Shared parts for whole blocks" and section 6). The facts are in `briefs/info.md`; where the two disagree, this file wins. The screens are good: you fix and complete them. The library changed since they were made, so look at every screen once.

## A. Swap the hand-drawn copies for the shared parts (`X.swap`)
1. **On this page**, the contents list: 111:27907, 111:29809, 111:30343, 111:40187, 111:40420, 111:40664, 111:30582. The links go into its slot "Links", the first one is `State: "Here"`.
2. **Source row**: the three rows in each "Source list" 111:30386, 111:30626, phone 111:65575.
3. **Point card**: "What it can reach" 111:44986, 111:45268, 111:45572 (the control above it, 111:45452, stays outside the card or goes on top of it, as now), phone 111:69690.
4. **Example card**: the cards in 111:45028, 111:45309, 111:45619; phone 111:69713, 111:69716, 111:69719, 111:69722.

## B. Fix
5. **How it's calculated** 111:29713, phone 111:64543. The text says a normal value gets no word, but tiles and cards say "Normal". New: "About one course in four gets the low word and about one in four gets the high word. The rest is Normal." The row "Small sample": "Under 30 students or answers we show the number with this label instead of the word."
6. **Help** 111:40568, phone 111:65263: at launch there is no sign-in, so draw **six** steps: step 6 is "Connect your own AI". Lead: "Six short steps. Each one has a link to the right place." The note says: "Ask the assistant" comes back as a step after launch.
7. **Privacy** 111:40324, phone 111:65081. Add what is missing, in the same short words:
   - In the list "In this browser": "Courses you took before", "The ones you marked in the planner, so it stops asking".
   - "Your plan", second part: "A link you share holds a copy of the plan without grades. Anyone with the link can open it. The copy is in the link itself: our server makes the link but keeps nothing. Opening it sends the plan to our server once, to check it."
   - New part **"Problem reports"** after "Error reports", also in the contents list: "When you report a problem with a course, we get the course code, what you picked and your note. No name and no IP address. A copy goes to a private chat of the people who run DTU Compass. We delete reports after 90 days or when they are solved."
   - "Cookies and signing in": at launch nobody can sign in. The text stays, the note says: "Cookies and signing in: only when sign-in is switched on. Until then this part says: DTU Compass has no sign-in and sets no cookies." Draw the launch words: "DTU Compass has no sign-in yet and sets no cookies. If that changes, this page says so first." and put today's words into the note's place for later. The same in "Your AI assistant": keep only the first sentence at launch.
   - The note keeps: "A person must check this text before launch."
8. **Data status** 111:30247 and 111:30486, phone 111:65465, part "Something wrong?": first "Open the course and press “Report a problem” at the bottom of the page.", with the link "Find courses", then "For anything else, tell us on GitHub.", with the link "Report it on GitHub".
9. **Questions and answers** 111:40091, phone 111:64856: check every answer (also the closed ones: set Open to Yes for a moment, or read the property) against 6, 7 and 8.
10. **Footer**: the note of the phone screen About says: "The phone has no footer: the menu at the top right holds the same links."
11. Shared plan in every text: the address is `/plan/import#v1…`, never `/plan/shared`.
12. Notes: every note starts with the launch tag, then the address. The layout is the same everywhere, `**Launch** · /about · …`, like on the other pages.

## C. Add
13. Phone states: **On this page, open** (How it's calculated, the sheet with the eight links, the part you read is marked).
14. Phone states: **Your assistant, open** (Connect your AI, sheet with the six names, Claude chosen), if the Select field has no open state: a sheet with rows like the Menu part.
15. Desktop states: **Questions and answers, one from a link** is not needed. For states drawn on the desktop only add one line to the desktop note: "Phone: same words, one column."

## D. Finish
Run `settle()`, look at every screen, and check: contents list and headings have the same words in the same order, no old words, nothing cut. If a finding is wrong or already done, say so in your answer and change nothing.
