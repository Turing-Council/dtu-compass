# Account and assistant: second round, after the independent review (23 Dec 2026)

Work only on your page. All facts below were checked in the code.

1. **Requests (wrong promise)**, Approvals 113:68994, phone 115:31543, note of 115:13499. By ADR-013 (`decide_approval`, `plans:write`) a connected assistant may answer its own request
   after it asked the student in its chat; the server cannot check that it asked. Write: "Your assistant asks you first. You can say yes in the chat or on this site." The note says
   the rest: a request lives 24 hours, every answer is logged with who gave it.
2. **Your data 115:4390, phone 115:37488**
   - "Your plan": "A link to a plan in your account shows its newest version from our server, until you stop sharing. Grades are in it only if you turn that on."
   - Copy "Problem reports" and "Courses you took before" from the launch page Privacy 111:40324 (page "Info pages", read only; the reports text is changed there today:
     see `fix-info-2.md` point 1 for the new words) and add both to the contents list.
   - "Your account": "We keep your profile, your plans with grades and earlier versions, requests from assistants, your access tokens, your sign-ins, and how much you used the assistant."
     Compare with `backend/dtuca/api/account.py` (export).
   - Access for assistants: "It can read and change your plans and profile, export your data and answer requests."
3. **My plans 113:68441 and every copy** (114:2674, 114:3196, 115:13499, 151:23774, 151:23794, phone 115:31058, 115:36631, 151:23826): My HCAI plan has 47.5 of 120 ECTS, like the
   planner screens of this page. The bar of the third semester is 10 of 30.
4. Menu, signed out 114:1785: rows Data status and Help, in the order of the launch menu (Find courses, 140:49055). Phone menus 115:36144 and 115:36631: "Data status" after
   "How it’s calculated".
5. **Plans menu, signed in** (your task 13): the library can do it now. Menu `Of: "Plans"`, property "Show plans in this browser": a second group "Only in this browser" with one plan.
   New screen on the planner, desktop and phone. The first heading then says "In your account". A plan of the second group has "Save to my account" in its own menu, or say what happens.
6. Words that changed in the library today: "Edit plan" (was "Edit details" and "Edit name and details"), "Download my plan". Look for old words on your page.
