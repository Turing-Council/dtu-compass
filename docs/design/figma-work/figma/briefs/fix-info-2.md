# Info pages and App icons: second round, after the independent review (23 Dec 2026)

Pages "Info pages" (id 111:27773) and "App icons and share images" (id 140:31962), one after the other. All facts below were checked in the code.

1. **Privacy 111:40324, phone 111:65081, reports (wrong promise).** `purge_feedback` deletes only our own record; the message in the council's chat stays. Write:
   "We delete our record after 90 days or when the problem is solved. The message in the council’s private chat on Discord holds the course number, what you chose and the first
   300 characters of your note. It stays until someone there deletes it." No name and no IP address are in it.
2. **Connect with my plans 111:45357 (wrong promise).** By ADR-013 a connected assistant may answer the request itself after it asked you. Write: "Sharing or deleting a plan
   needs your yes. Your assistant asks you in the chat, or you say yes on this site." No sentence may say that it can't do this by itself.
3. **Connect your AI 111:44802, 111:45076, phone 111:69563**: "It can’t see or change your plans. It reads course data, and it can report a mistake in it."
   (`report_data_issue` is a public tool.)
4. **Data status 111:30247, 111:30486, phone 111:65465, and Questions 111:40091, 111:64856**: "Open the course and choose “Report a problem”. On a computer it is in the box on
   the right, on a phone in the … menu."
5. Privacy, row Settings: "Language" at launch. "and theme" moves to the "words for later" (150:104275), and the note there gets "The dark theme comes after launch."
6. Words for later (150:104275), add: "A link to a plan in your account always shows its newest version, until you stop sharing. Grades are in it only if you turn that on."
   and for assistants with access: "It can read and change your plans and profile, export your data and answer requests."
7. How it's calculated 111:29713, phone 111:64543: "74% of 5,995 sign-ups passed", and one short sentence that says what a sign-up is. Note: "The texts in
   `domain/formulas.py` change to these words, English and Danish. Low, Usual and High limits are new fields the server has to send."
8. Something broke 111:64108, note: "Light at launch. Dark with the dark theme."
9. App icons, Colours for the browser 140:43040: at launch one entry, #FFFFFF. The dark value is marked "After launch, with the dark theme".
10. App icons, In use 140:51206: today's title rule stays (CRS-12). Two different forms, checked in
    `web/app/(site)/course/[code]/course-page.tsx:75-96` and `web/app/layout.tsx:33`:
    - browser tab: "02451 Introduction to Machine Learning: grades and evaluations · DTU Compass";
    - link preview: only "02451 Introduction to Machine Learning".