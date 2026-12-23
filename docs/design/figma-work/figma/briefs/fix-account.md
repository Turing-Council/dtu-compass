# Your page: "Account and assistant" (113:68435), 40 screens, all After launch. Fix what the review found, use the shared parts
Read `docs/design/figma-work/figma/GUIDE.md` first and follow it (section 4 "Shared parts for whole blocks" and section 6). The facts are in `briefs/account.md`; where the two disagree, this file wins. The screens are good: you fix and complete them. The library changed since they were made, so look at every screen once.

## A. Swap the hand-drawn copies for the shared parts (`X.swap`)
1. **On this page**: 113:68805, 114:4117, 114:4374, 114:4691, 114:4979, 114:5255, 114:5565, 115:4396, 115:4640.
2. **Point card**: "Plans in your account" 113:68646, 114:2845, 114:3133, 114:3398, 114:3626, 114:3813, 115:13689; "What needs your yes" 113:69153, 114:5864, 114:6111, 115:4330.
3. **Window**: 114:4529, 114:4845, 114:5133, 115:4361, 115:4858, phone 115:37208 → `win(…)`, the content goes into the slot unchanged.
4. **Fact card** 115:12233, 115:12678 and **Grades card** 115:12185, 115:12630 (course 02451; the exam has no hours and no "to pass"). They sit behind the assistant: same place, same height as now.

## B. Fix
5. **Planner** screens 113:69217, 115:10418, 115:10912, 115:11407, 115:12953, phone 115:31691, 115:37357, 115:37607: the plan and its checks must be the same as on the page "Planner" now. Truth: 1 warning is one row, "3 semesters have fewer than 30 ECTS", "Autumn 2026 has 20, spring 2027 has 17.5 and autumn 2027 has 10." after the fix (15 before it); the tip is "02282 builds on two courses"; "4 tips hidden, you know these already. Show". The defaults of Plan checks and Check row say this. A semester that is over says "Add a course you took".
6. **Signed out while planning** 115:11407: everything that changes the plan is off (Add course, the dots, Move, Fix), the plan stays readable. The banner has two actions: "Sign in again" and "Download my plan". Say in the note why nothing can be changed: it would be lost.
7. **My plans**: draw the menu of a row (Menu `Of: "Plan row"`), desktop from 113:68441 as a new screen "My plans, menu of a plan", phone as a sheet. Deleting a plan in the account asks: "Delete “Plan B with more robotics” from your account? This can't be undone."
8. **Account** 113:68709, 114:4021 and the copies behind the windows, phone 115:31297: the language works at once, so it stands outside the form with "Save": its own Settings row under the form, "Language", "Changes the site at once, on this account and in this browser." (`en | da`).
9. **Your data** 115:4390, phone 115:37488: add a paragraph "The assistant on this site": "When you ask the assistant, your question, the conversation and what it looks up, your plan too, go to the service that runs the language model. We don't keep the conversation, only how much you used it each day." The note says: "A person must fill in which service it is, where it runs (EU) and how long it keeps questions (at most 30 days), and check the whole text."
10. **Phone, signed in, a request waits** 115:31058, 115:31543, 115:36631: the menu button of the Top bar has the dot (`Show dot`).
11. **Menu, signed out** 114:1785: the page behind is Saved with 8 courses, so the header says Saved 8.
12. **Assistant changed my plan** 115:12953: the toast covers a course title. Move it so that it covers neither a title nor the panel.

12a. **"Plan B with more robotics" holds 90 of 120 ECTS**, like in the Plans menu of the planner. The old facts say 41: change it everywhere on this page.
12b. In the Plans menu the newest step is "Added 02561 to Autumn 2027" (Undo names it), like in the version history.

## C. Add
13. **Planner, plans menu, signed in** (desktop): Menu `Of: "Plans"` with the plans of the account ("My HCAI plan" chosen, "Plan B with more robotics"), then "Only in this browser": "First idea". If the part cannot show this, report what is missing and draw nothing.
14. **Share, stop sharing** (desktop, phone): the Share panel for a plan in an account whose link is on: the link, who can see it, "Stop sharing". (Share panel has a state for it; look with `help`.)

## D. Finish
Run `settle()`, look at every screen, and check: the first line of every note is **After launch**, one red main button, nothing cut, sheets at the bottom edge. If a finding is wrong or already done, say so in your answer and change nothing.
