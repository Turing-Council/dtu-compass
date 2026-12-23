# Your page: "Account and assistant"
Read `docs/design/figma-work/figma/GUIDE.md` first and follow it. Then build the screens below on the Figma page **"Account and assistant"** (new). **Everything on this page is After launch**: the first line of every note is `**After launch**`. There is no frozen design for these pages: you set it, as calm as "Compare and saved" and "Info pages" (look at Saved courses 106:33360, Privacy 111:40324 and Connect 111:45357 for the layout of cards, headings and rows).

Sources of true words and states: `docs/design/figma-work/audit/code-inventory.md` 1.8 and 1.9 and the rows "Assistant dock" and "Assistant panel" in §3; `web/lib/i18n.ts` lines 640 to 700 (plan sync with the account), 731 to 855 (approvals, account, assistant), 1101 to 1126 (download and delete your data). Keep the meaning, make the words shorter and plainer.

## Library parts made for you
- **Account button** (inside Header as "Account"): `deep: { Account: { Who: "Signed in" } }` or `"Signed in, one waiting"`. Every signed-in desktop screen shows it.
- **Menu** `Of: "Signed out"` and `Of: "Signed in"` in both looks (Popover under the account button, Sheet from the menu button of the phone).
- **Assistant panel** (State Empty, Answer, Working, Plan changed, Needs your yes, Problem, Limit reached, Signed out × Device). Desktop 420 × 600, place it at `abs: [996, 276]` on a 1440 × 900 page (24 from the right and the bottom), without scrim. Phone 390 × 640, `abs: [0, "bottom"]` with `scrim(390, 844)` behind.
- Button "Ask the assistant": Button, Kind Dark, Size lg, icon "message-square", at the bottom right, 24 from the edges; on the phone 16 from the right and 16 above the tab bar.
- **Plan row**, **Settings row** (Button, Danger, Switch, Link), **Approval card**, **Code box**, **Field**, **Select field**, **Checkbox row**, **Confirm**, **Banner**, **Toast**, **Empty state**, **Skeleton**.

## Facts and limits
- Sign-in is optional. The council runs it (Turing Council account), so the sign-in page itself is not ours: "Sign in" leaves the site and comes back to the same page. If the server has no sign-in, none of these pages exist.
- The student in all screens is "Alex Jensen", a made-up name. No real people.
- Plans in the account: at most 20. Plans in this browser: at most 5. After signing in nothing moves by itself: the student saves each browser plan to the account or leaves it.
- Tokens: at most 10. A token is shown once. Making one needs a sign-in within the last 10 minutes. A token can "Read my plans" or also "Change my plans". Call it "Access token" and say what it is for: "For an AI assistant that can't sign in by itself. It works like a password."
- Requests (approvals): an assistant can't share, publish, show grades, change the text of a shared plan or delete without a yes. A request expires after 24 hours. Deleting needs press and hold.
- Assistant: only when signed in and switched on by us. It has a daily limit for each student and a monthly budget. The conversation is not saved. Its changes to a plan can be undone.
- Dates: today is 23 December 2026. Example tokens: "Claude Desktop on my laptop", can read plans, made 3 December, last used today; "Codex", can read and change plans, made 28 November, never used.
- Example plans: "My HCAI plan" (52.5 of 120 ECTS), "Plan B with more robotics" (41 of 120 ECTS). In this browser only: "First idea" (30 of 120 ECTS).

## Desktop (header `here: "None"`, content 1280, one text column of 680 or 760 where it is text and rows)
1. **My plans** (`/plans`): h1 "My plans", one line of text, main button "New plan", other button "Import a plan", two Plan rows, then "Only in this browser" with one Settings row and the button "Save to my account".
2. **Account** (`/account`): Profile (display name with its hint, programme, start term, language, "Save"), Access tokens (text, two rows with "Revoke", button "New token"), "More" (rows with links: Approvals, Your data, Turing Council account).
3. **Approvals** (`/approvals`): one line of text, two waiting cards (share, delete).
4. **Assistant on the planner**: copy the screen "Fixed, with Undo" or build a planner page with `planHead`, `plan4("fixed")`, height 900, panel in the state Answer. Account signed in.

## Desktop states
5. **Menu, signed out** (over any calm page). 6. **Menu, signed in, one request waiting**.
7. **My plans, none yet**. 8. **My plans, browser plan saved** (row gone, toast). 9. **My plans, could not load**. 10. **Loading** (My plans).
11. **Account, signed out** ("Sign in to see your account"). 12. **Profile not saved** (field in the state Error). 13. **New token** (window with name and two checkboxes). 14. **Token made** (window with Code box, "Copy it now. You can see it only this once.", button "I stored it"). 15. **Sign in again to make a token**. 16. **Ten tokens, no more** (button off, text says why; show three rows and "Show all 10"). 17. **Revoke a token** (Confirm).
18. **Approvals, none waiting**. 19. **Approvals, answered** (Approved, Rejected, Expired). 20. **Approvals, sign in again**.
21. **Your data** (the block "Your account" on the page Privacy, only for people who signed in: download, delete, link to the council account). 22. **Delete my account** (window: what is deleted, one checkbox for the shared plan "Keep “My HCAI plan” online without my name", one checkbox "I understand that this can't be undone", button "Hold to delete my account", off until the second box is ticked: show it ticked).
23. **Planner, a request is waiting** (Banner Info with "Review"). 24. **Planner, changed somewhere else** (Banner Warning). 25. **Planner, signed out while planning** (Banner Problem with "Sign in again").
26. **Assistant button on a course page** (copy the course page Overview from the page "Course page" is not possible, so use `desk` with the Course head of 02451 and its first tiles, height 900). 27. **Assistant, nothing asked yet** on the same page, with the examples about this course: "Is 02451 hard?", "What do I need before 02451?", "What can I take after 02451?". 28. **Assistant changed my plan** (panel Plan changed and the toast with Undo; the plan shows the change). 29. **Assistant needs my yes** (panel Needs your yes on My plans).
The states Working, Problem, Limit reached and Signed out are in the library: say so in the note of screen 27, no own screens.

## Phone
30. **My plans**. 31. **Account**. 32. **Approvals**. 33. **Assistant on the planner** (sheet, Answer).
## Phone states
34. **Menu, signed out**. 35. **Menu, signed in**. 36. **Token made** (sheet). 37. **Approvals, none waiting**. 38. **Assistant, nothing asked yet**. 39. **Your data**. 40. **Assistant button on the planner** (above the tab bar).
Phone pages: `top: "Home"`, tab "None" ("Planner" for the planner screens).

## Notes must say
What signs in and where it comes back, what is saved where, what a screen reader hears, where focus goes (after making a token: to the token; after revoking: to the line that says it), and the today files: `app/(site)/account/account.tsx`, `app/(site)/approvals/approvals.tsx`, `app/(site)/privacy/account-island-body.tsx`, `components/assistant-panel.tsx`, `components/assistant-launcher.tsx`.
