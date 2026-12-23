# DTU Compass web: code inventory (what a Figma file must cover)

Read from the source on 2026-12-23 (working tree, branch `fix/test-login-cookie-quotes`). Nothing was run: states are what the code handles, not observed on screen.

Path keys: `A/`=web/app, `S/`=web/app/(site), `C/`=web/components, `M/`=web/components/motion. Line numbers are from grep and point at the block/state's code (±a few lines). EN labels are quoted from `web/lib/i18n.ts` (the only string file; there is no web/messages). `{x}` = placeholder.

## 0. Global frame (every route)

Locales: EN at `/…`, DA at `/da/…`. Themes: system / light / dark.

**Skip link** `A/layout.tsx:59`: "Skip to content" → #main; visible only on focus, forced dark.

**Header** `C/site-header.tsx:16`
- MCP banner above it (`C/mcp-banner.tsx:11`): "Ask about courses inside your AI agent." + "Connect over MCP, free and open to every student." (body hidden < md) + agent logos + "Connect" (→/connect) + X "Dismiss" (stored in localStorage `mcp-banner`). Hidden on the planner when the setup card shows (globals.css).
- CompassMark + wordmark (home link). Nav (aria "Main"): "Explore"/search, "Planner", "Compare"; underline on current page.
- "Command ⌘K" / "Ctrl K" pill (`C/header-nav.tsx:148`) → command palette.
- Language link "Dansk" (`C/locale-switch.tsx:12`, aria "Dansk: dette site på dansk").
- Theme button (`C/theme-toggle.tsx:56`): cycles System→Light→Dark, icon swap; text label hidden < sm; aria "Theme: {cur}. Switch to {next}."
- Account (`C/account-control.tsx:25`): placeholder while unknown; "Sign in" pill (:53, :61); **nothing at all if AUTH_ENABLED is off** (:56); signed in = initial avatar `<details>` (:78): "Signed in as {name}" (truncated), "Account", "Sign out" → "Signing out…" (:105).
- Below lg: burger "Menu" (`C/header-nav.tsx:49`): panel under header over a scrim (:81), holds nav, language, theme; Escape / outside tap close; icon morphs to X.

**Footer** `C/site-footer.tsx:11` (always dark, both themes): wordmark, "The voice of DTU Compute.", Turing Council lockup, "DTU Compass is made by" blurb; groups "Get started" / "How it works" / "Elsewhere": How to use (/help), "Replay the tour", "Connect your AI", About, FAQ, "How it's calculated", Data, Privacy, "Source on GitHub", "kurser.dtu.dk"; "Data as of {date}" (hidden if null); four-colour bit-grid strip (`C/footer-strip.tsx:11`, reveals on scroll). Extra bottom padding when the assistant dock is on the page.

**Global overlays** present on every page: command palette, tour welcome/tour (§3). Assistant dock only on /search, /course/*, /plan*.

## 1. ROUTES

### 1.1 Home `/` — `A/(home)/page.tsx`
No query params. Order:
1. Hero (:90–125): eyebrow "For DTU students · by Turing Council"; h1 "Know the course before you sign up."; lead "Grade distributions, course evaluations and prerequisites for DTU courses. Every number shows how many students it is based on."; large search (:102; placeholder "Course code, title or topic", ⌘K keycap, submit button); "Try" + example course-code badges (:104); "Surprise me" (→/random, :113); "Ask the assistant" text link (:117; opens dock if present, else /connect; signed-in student → /plan).
2. 3D grade terrain of one course (:227–285): orange = fail bars; "Drag to turn" hint (`C/grade-terrain-live.tsx:151`); static picture under reduced motion / Save-Data / <4 cores or GB; ≤8 terms; caption = course link + "Share of students per grade in each of its last {terms} exam terms, newest in front. Orange bars did not pass."; sr-only table. States: loading `HeroReserve` skeleton (:126,:167); no data = empty reserve box (:167).
3. "What every course page shows" (:290–325): lead, At-a-glance tiles, "Fits your week" grid (:309), "Before you start" list incl. "No prerequisites listed." (:315,:328), button "Open the course page · {code}". Skeleton :185; **whole section hidden** if no featured course (:292).
4. Planner teaser (:135–155): "Degree planner" / "Plan your whole degree" / lead; StarterPlan rail (:358): programme name, "Starter template" badge, "{n} ECTS", one column per term, suggested courses dashed "Elective". Skeleton :209; hidden if no starter template (:360; templates need human approval, so production may show none). Magnetic button "Open the planner" (:151).

Error: `A/(home)/error.tsx` → Unavailable (§1.17).

### 1.2 Explore `/search` — `A/(search)/search/page.tsx`
Params: `q, teacher, tname, sort, order, cursor, level, lang, period, dept, exam, scale, slot, xslot, xday, campus, ects_min, ects_max, rating_min, workload_max, like (alias add), not`. `/discover`, `/recommender` redirect here; `/browse` 301s v1 filters here.

Order:
1. h1 "Explore courses" (:84) + lead; one large input "What are you looking for?" / "e.g. machine learning, not too heavy, autumn" with spinner↔keycap; "Search" button only without JS (:110).
2. Intent note (`explore-island-body.tsx:290`): "Updating results…" / "Turned into filters: {words}." / "Not used: {words}." / "To fit your plan, make one in the planner first."
3. Active-filter chips (:414–480): × remove "(remove)"; value chips are dropdowns (:429): rating 3/3.5/4/4.5, workload 2/2.5/3/3.5/4, period, language, level; "Like {code}", "Not {code}", "Taught by {name}" or "One teacher's courses" (:502); "Clear all".
4. "Skip to the course list" link (:131).
5. Browsing state only (no query/filters): row "Highly rated, light workload" (`rows.tsx:126`, needs ≥10 responses); personal rows (§1.2a); "Taken courses listed on studieplan.dtu.dk? …" + "Import into the planner" (:140).
6. Filters `<details>` "Filters ({n} active)" (:151; collapsed on phones, permanently open rail ≥64rem). Contents `C/filters.tsx:18`: Level, Language, Period checkbox pills with counts (0 = disabled, dim); "Rating at least" Any/3/3.5/4/4.5; "Workload at most" Any/2/2.5/3/3.5/4; "More filters" (:41, auto-open if used): ECTS Min/Max (step .5), Department (scroll list), "Exam form", "Grading scale", Campus, "Has slot", "Not on these days". Without JS: "Search" button (+"Press Search to apply filter changes.").
7. Results header (:208): "{n} courses" / "All courses" / "No results"; "Ask about these results" (:394); "Sort by": Best match, Course code, Title, Rating, Workload, Average grade, Fail rate, ECTS, Best value; "Order": Default/Ascending/Descending (only once sort/order set).
8. "{n} hidden with “Not this”." (:250).
9. Card grid of CourseCard; with a query the first spans 2 cols on xl. Card actions `rows.tsx:45`: "+ Plan", "+ Compare", thumbs-up "More like this", thumbs-down "Not this".
10. Pagination: "Showing {x} of {y}", "First page", "Next 25 courses" (pending sweep, :260–275).

States:
- Invalid filters (HTTP 422) :240: "Some of these filters are not valid ({msg})." + "Start over with just the search words".
- Zero results :519–565: "No courses match all of these." + up to 3 "Remove {filter} → N courses" rows; or "Try fewer or different words, a course code such as 02105, or browse all courses".
- Recommendations mode (`like=`) :282–390: "More like {codes}"; weak "None of these is a strong match…" (:330); "Left out: {codes} (not a current course with a description)." (:331); collapsible "Prerequisites met: {n} courses unlocked" (:334); "No courses match these filters. Try removing some."; errors (:301–307) "We can't read free text right now…", "Something in this request isn't valid ({msg}).", "Suggestions aren't available in this version of the course catalogue yet.", "Suggestions aren't available right now."; "Based on {what}" / "+{n} more"; "Next 20 courses" / "First page".
- Crash → `A/(search)/error.tsx`.

#### 1.2a Personal rows (`rows.tsx:101–194`, island `explore-island-body.tsx:345`)
"Fits your plan", "In your study line", "More like your basket", each with a reason sentence, ≤3 cards + "See all"; card adds a "why" line ("fits {terms} · prerequisites met · rated {v}/5 · n = {n} responses"). Phones: horizontal snap scroll. Skeleton (:372) only if there is a plan or basket; otherwise nothing.

#### 1.2b +Plan / +Compare feedback and tray (`explore-island-body.tsx:202–335`)
Button states: "+" → check ("already in plan/tray"). Status: "Added {code} to “{plan}”, {term}." + "Open plan"; "{code} is already in “{plan}”."; "You already have 5 plans, the maximum. Add it from the course page instead."; "Couldn't save in this browser."; "Your plans were saved by a newer version of DTU Compass. Reload the page."; "You can compare up to 4 courses at a time."
Compare tray: fixed bottom region "Compare tray", code chips with "Remove {code}" (:312), "Clear", "Compare {n}" (:329). Persists across visits; lifts above the assistant dock.

### 1.3 Course `/course/[code]` and `/course/[code]/[year]` — `S/course/[code]/course-page.tsx:102`
Param `?term=` (exam term). Lower-case code → 308; unknown → §1.4. Order:
1. Breadcrumb "Courses" / code; academic year; badge "Discontinued" (:166); h1 (hyphenates, wraps anywhere) + other-language title; badges (code, ECTS, level, language…).
2. Actions: "Add to plan" (:194), "Compare with other courses", "Ask about this course" (:201; only signed in AND assistant on), "Other years" dropdown with ‹ Earlier / Later › (:206, :738).
3. "This course is no longer offered. Replaced by {links}" (:216).
4. "Notice from DTU"; 280-char teaser + "Read the full description".
5. "At a glance" (:242, `course-glance.tsx:18`): tiles Rating (/5), Workload (/5), Pass rate (%), Average grade (−3…12), each with sample size "n = {x} {students|responses}" + "Small sample" (<30), info popover "What “{label}” means". States: "No grades or evaluations yet. This may be a new course." (:24); "Hidden"/"Not shown for 3 or fewer students"; "Too few"/"Fewer than {n} students: not shown"; "Pass/fail"/"Graded pass/fail, so there is no average"; "No data"/"Not available for this course"; "Includes terms as {codes}".
6. "Before you start" (:578): prerequisite graph (`prereq-graph.tsx:60`): "Prior knowledge" → "This course" → "Leads to"; "One of" boxes; dashed = "recommended" (legend only if present); empty "No prerequisites listed." (:117); title skeleton while loading (:179); phones stack; hover/focus dims others. Chips marked "✓ in your plan"/"✓ passed"; "Overlapping courses" + hint; "What DTU says you should know".
7. "Fits your week" (:255, `course-glance.tsx:105`): E/F week grids (Mon–Fri × 8–12/13–17/18–22); per-period lines, "times not published", "3-week period, full days", "Schedule not published" (:119), "Option {n} of {total}"; "Exam: {forms} · exam slot {x}" (:131).
8. "Course details" (:258): Exam, Exam slot, Aids, Grading, Duration (weeks), Department, Campus; empty rows omitted (:616).
9. "Grades" (:276): "Exam term" picker (:720, hidden if <2 terms), "(re-exam)", "as {code}"; 7-step 12…−3 + Pass/Fail bars (`C/grade-distribution.tsx:33`); legend "Hatched: not passed", "Dotted: passed (pass/fail)", "Outline: {term}", "Bars scaled to the most common grade" / "…largest share in either term"; notes "Grades are hidden for this term: 3 or fewer students took the exam." (:85), "No grade data for this term." (:87); "{n} students registered but did not show up (not counted above)." (:811).
10. "Workload" (:288, :528): x/5, words "Much lower than expected"…"Much higher than expected", 5 heat cells, n, "{pct}% said the course took much more time than its ECTS suggest."
11. "What students said" (:293, :892): rings Learning/Motivation/Feedback "answered 4 or 5"; "Answers per question" (open by default, :926) with 1–5 bar charts; "Fewer than {n} responses: read with care." (:924,:948).
12. "All terms" table (:298, :820): Term, Avg grade, Fail rate, Graded, Rating, Responses; "Hidden (≤ 3 students)", "Too few", "—", "No data"; phones "Scroll sideways for every column →" (:827).
13. "Teachers": initials avatar, name, "Responsible"/"Co-responsible", "Their courses", profile link.
14. "Official course description" (:1003): General course objectives, Learning objectives, Content, Scope and form, Exam, Remarks + "From kurser.dtu.dk, in the language DTU provides." (DTU HTML, any length).
15. "Similar courses" (:349, :383): rows with columns Course, ECTS, When, Rating, Workload, Pass rate, Avg grade (`C/course-row.tsx:54`); "More courses like {code}"; skeleton (:435); **hidden** on failure/none (:385).
16. "Sources": 3 external links, "(search for {code})".
17. Report a data issue (:375, §3). 18. Assistant dock (:376).
Panels with no data are not rendered (grid reflows).
OG image per course: `opengraph-image.tsx` (§5).

### 1.4 Course not found (status 404) `S/course-not-found/page.tsx:35`
"404"; title "{code} wasn’t offered in {year}" / "No course {code}" / "Course not found" (:45); buttons "Search the catalogue", "Go to the front page"; either "Years with an offering:" chips (:57) or "We couldn’t find that course code. It may be new, renamed or mistyped." + "Did you mean" ≤5 (:75).

### 1.5 Compare `/compare?c=02105,01017` (or `codes=`) — `S/compare/page.tsx:26`
h1 "Compare courses"; input "Course codes" (placeholder "02105, 01017") + "Compare"; hint "Enter 2 to 4 course codes, separated by commas." or, with one code, "Add at least one more course code to compare." (:70). Notices (:52–54): "You can compare up to 4 courses at a time. Leaving out the last {n}.", "Not a course code: {codes}.", "No course found for {codes}." Columns 1–4 (:83; stacked phones, 2 at md, n at lg): code chip + year, title link, ECTS + languages, At-a-glance (all its missing states), "Fits your week" (:108), "Before you start" (:111). Empty = form only. No remove-column control. No client loading state.

### 1.6 Planner `/plan` — `A/(site)/plan/{page,loader,planner,board}.tsx`
h1 "Study planner"; lead "Plan term by term. We check clashes, prerequisites and ECTS as you go." (hidden on phones). Client only.
- Loading: header-card + semester skeletons, sr "Loading your plans…" (loader.tsx:34–46). No JS: "The planner runs in your browser and needs JavaScript. …" (:29).

**A. Start screen (no plan, or "+ New plan")** planner.tsx:1057
- Read-only "Example" board "Software Technology, first year" + lead; "Start from this", "Start blank", "Import" (:1272–1320).
- "Start a plan" / "Pick a starting point. You can change everything later." + "Cancel". Three cards: "From my programme" (:1152; only if templates exist; MSc programme + Intake; "Checks paused" message on failure); "Start blank" (:1190; "Plan name", programme, "First term", "Create plan"); "Import" (:1214; hint, "Pasted text is sent to our server to be read, and isn't stored.", textarea "Plan link, plan JSON or studieplan text", "Choose a JSON file"/"No file chosen", "Preview"; busy "Checking…"; error "That isn't a plan link, plan JSON or studieplan text we can read.").
- "For power users: Plan with your AI assistant" (:1250). Full: "This browser already holds 5 plans, the maximum. Delete one first."
**B. Preview** (:1346): "Preview", "This plan came from a link or file. …" (:1378), title, "{courses} over {terms}", "{problems} and {warnings} to look at." + ≤5 issues (:1395) / "No problems found." / "Not checked yet: …" / "Checking…", warnings ("Courses without a term were put in {term}."), term→code chips (suggested dashed), "Add as new plan" → "Adding…" → "Added as a new plan. Your other plans are unchanged.", "Cancel".
**C. Banners/notices** (:387–552): "We couldn't read the plans saved in this browser. We kept a copy and started fresh."; "These plans were saved by a newer version…"; "Another tab saved plans this page can't read…"; "This browser won't let us save…"; "This browser wouldn't save it, so nothing was added. …". Account sync (:571): "Your last change isn't saved in your account yet. Trying again in a moment; keep this page open."; "You were signed out…" + "Sign in again"; "That plan was deleted somewhere else…"; "Your account didn't accept that change…"; "This plan was changed somewhere else…"; "Your account can't be reached right now…". "Your AI assistant just changed this plan." + "Undo"/"Dismiss" (:500) → "The assistant's change was undone."; "Last changed by your AI assistant." / "…a connected agent." (:516); "1 change / {n} changes an agent asked for are waiting for your approval." + "Review".
**D. Setup checklist** `setup.tsx:15`: "Get set up · {n} of 3", progress bar, X "Dismiss"; steps "Connect your AI to your account" (+"Connect your AI"), "Bring in your current plan" (+"Copy prompt", "or paste it here"), "Have your AI review your plan" (+"Copy prompt" → "Copied"); done steps checked (sr "done"). Signed in only, until dismissed or all steps done; waits while the tour runs (planner.tsx:428–433).
**E. Account import card** (:620, signed in with browser plans): "Save your plans to your account" + lead; per plan "Import as new plan" (progress "Importing…") and "Hold to discard"; messages "Discard “{title}” from this browser?…", "“{title}” is now a plan in your account…", "“{title}” couldn't be imported…", "“{title}” was discarded from this browser."
**F. Toolbar** (:700–1000): ECTS dial (:814,:1018; hidden on phones), "Academic timeline", plan title, verdicts "No missing prerequisites"/"{n} missing prerequisites", "No schedule clashes"/"{n} schedule clashes" (:823); "Undo", "Redo", "History" (:835 popover: "Version {n}", "Current", "Restore" → "Restored version {n}"), "Plan options +/−" (:839, below lg). Options: plan select (optgroups "In your account"/"In this browser" :890), "Plan name" (≤120), "ECTS target per semester" 20–35 step 2.5 (account: whole numbers only), "MSc programme" + "Intake", phone Redo, "Copy link" (:945; "Making a link…"/"Copied"/"Link copied. Grades are never included."/"Here is the link: copy it below…" + readonly field :771/"We couldn't make a link right now. Download the plan instead." :766), "Download JSON", "Links and downloads never include grades.", "+ New plan" (disabled when full), "More" popover (:957) with "Hold to delete plan" ("Delete “{title}” from this browser/your account? This can't be undone." → "Deleting…" → "Plan deleted"). Footer: "Saved in this browser only. Safari may delete it after 7 days…" / "Saved in your account." / "Saving to your account…".
- Leaving with unsaved account change: native `beforeunload` (:211) and native confirm "Your last change to this plan isn't saved in your account yet. Leave it anyway?" (:249).
- "Rules aren't covered for this programme intake yet, so there is no progress to show."
**G. Programme progress** (only MSc programme with rules) `programme.tsx:66`, `C/programme-ring.tsx:23`: donut (solid passed, hatched planned, "ECTS planned", "{passed} passed", "Solid: passed · Hatched: planned", sr table), "{met} of {total} requirements met · {name}" (collapsed on phones), "Requirements" details (:128). `requirements.tsx:17`: category sections (Polytechnical foundation / Programme-specific courses / Electives / Thesis, "Thesis · not placed"), rule badges "Mandatory", "Mandatory: one of", "Choose {n} of {count}", "Choose {n} ECTS", "Choose {min}–{max} ECTS", "At least/Up to", "Fill the remaining {n} ECTS"; "Met"/"Not met" (:124); "Any course that counts here." (:127); >8 codes → "Show all {n} courses" + "Filter courses" + "{n} matching"/"No course matches." (:134–140); chips "+ Plan", "passed", "in plan" (:155–181); "Not placed in the planner yet."; "Not counted (…): {codes}"; "Check yourself" notes; "Rules for the {intake} intake…" + "Curriculum page"/"Programme specification".
**H. Board** `board.tsx:74` (readOnly variant at :100 for the Example)
- Phones: fixed bottom bar (:188) "{n} / {target} ECTS", "Checks: {…}" ("all clear"), "Jump to" select, Undo.
- Semester (:289): "{term} semester" (phones collapsible, past folded, "{n} to check"); ECTS bar with hatched "over by {n}" (:267,:283); "Week"/"Hide week"; term rail with node pills; "No courses yet." (:511); "Add course" and "Fill this term" (:520).
- "Add course" combobox (:938): "Add course to {term}", "Course code or name", "No course found" (:1027), "Close"; arrows/Enter/Esc.
- Fill panel (:335–465): "Suggestions for {term}" + hint, 3 skeleton rows "Checking…" (:417), "Rating {r}/5 ({n})"/"No rating yet", "Add"→"Added", "No suggestions fit this term.", "Add a course first: …", limited/paused messages, "Left out {n} that would take this semester more than 5 ECTS over your target." (:453).
- "Add a semester"; switch "Show July and August" (:245).
- Course card (:539–690): status dot (planned outline / enrolled ring / passed / failed), code, programme tag POLY/PROG/ELEC, title 2-line clamp, "{n} of {total} ECTS", ≤3 slots, status + grade, "Suggested" (dashed), "continues from/in {term}", issues (diamond=Problem, triangle=Warning, ring=Note, "Clash", "+n"), dragging style. Expanded: "Move to…" select ("not offered then"), "Move", "Status" (Planned/Enrolled/Passed/Failed), "Grade (private)" (12,10,7,4,02,00,−3 / "No grade"; only when passed), "Keep it" (suggested), "Remove {code}" (:702–760). → "Removed {code}." / "Added {code} to {term}." / "Moved {code} to {term}."
- Phones: tapping a card opens a bottom drawer (:761–872): grab handle, code/title, "Close", "Move to…", "Pick a term to move the course there.", terms with "Current"/"not offered then", "More terms ({n})", status/grade/remove.
- Desktop drag and drop (mouse only): lift "Picked up {code}. Drop it on another term, or press Escape to put it back.", cancel "{code} is back in {term}."; drop outline; dashed orange clash connector between cards (md+, :896).
- Week view (:1059–1200): "Week of {term}"; table (sm+) / per-day list (phones, "Free"); clash hatched; "or {…}" dashed alternatives; "18–22"; "No weekly classes in this term yet."; "Schedule not published: {codes}"; "3-week periods" lane.
- Checks panel (:1207–1315; sticky 20rem right rail on lg, collapsible above board below lg): "Checks", "Checking…", "{n} to check"; "These results may be out of date." + paused/"You're offline…"/"You're going a bit fast…"; "No clashes or missing prerequisites."; "Many clashes: we stopped listing at 200. Fix these first."; groups by term / "Whole plan" (folded if >4); issue cards with "Problem"/"Warning"/"Note", "Show {code}", "Apply fix: move {code} to {term} | remove {code} | add {code} in {term}" (disabled when stale) → "Done: {what}.". 14 issue sentences `plan.client.i_*` (clash, exam clash, mandatory/recommended prereq, point lock, not offered, ECTS off target, duplicate, unknown course, schedule unknown, ECTS unknown, BSc elective cap, BEng not allowed, other).

### 1.7 Import plan link `/plan/import#…` — `S/plan/import/page.tsx`, planner.tsx:1468
h1 "Import a plan". States: loading skeleton; "This link has no plan in it. Ask for a new link, or open the planner." + "Open the planner" (:1482); unreadable ("That isn't a plan link…"); Preview (B) with from-link warning; full (5 plans); after add → /plan. noindex.

### 1.8 Account `/account` — `S/account/account.tsx:56`
h1 "Account" + "Your profile and the personal access tokens your AI agents use." States: skeleton "Loading your account…" (:106,:379); "Your account can't be loaded right now…" (:107); "Sign in to see your account." + "Sign in" (:108).
- "Profile" (:195): "Display name" (≤80, placeholder "anonymous", hint), "Programme" ("Not set"), "Start term", "Language" (English/Dansk), "Save" → "Saving…" → "Saved"; "That didn't save. Check the fields and try again."
- "Personal access tokens" (:248): text; one-time box "Your new token “{name}”. Store it now: it is shown only once." + "Copy token"/"Copied" + "I stored it" (:254); list: name, "read your plans"/"change your plans", "Created {when}", "last used {when}"/"never used", "Hold to revoke" (:292) → "Revoked. Agents using it have lost access."; "You have no tokens." (:280); "To create a token you need to have signed in within the last 10 minutes." + "Sign in again" (:270); "That didn't work. Try again."; "You made too many tokens in the last 24 hours…"; "Create a token" (:305, disabled at max with "You have {max} tokens, the most allowed…"); form "New token": "Name" (≤80, "e.g. Claude Desktop on my laptop"), "Can" checkboxes, "Create token" → "Creating token…" → "Created".
- "More" (:354): links to approvals, privacy (download/delete), council account.

### 1.9 Approvals `/approvals` and `/approvals/[id]` — `S/approvals/approvals.tsx:36`
h1 "Approvals" + lead. States: skeleton "Loading requests…" (:146); unavailable (:85); signed out + "Sign in" (:86); "The request you followed is no longer open…" (:101); "No requests are waiting." (:102). Request card (:105): plan title, action ("Make the plan public (listed in the gallery)", "Share the plan with anyone who has the link", "Show your grades to people who can see the plan", "Delete the plan", "Change the text of a shared plan"), "What changes" + quoted user text, "Asked by the DTU Compass assistant"/"…a connected agent" (:115), "Asked {when}", "Expires {when}", "Approve" (or "Hold to approve" for delete, :123), "Reject". Linked request ringed and sorted first. Result line (:73–81): applied (with check) / deleted / "Rejected. Nothing changed." / stale / closed / expired / failed / "For your safety, sign in again to approve. Taking you there…". Card removed optimistically.

### 1.10 Connect `/connect` — `S/connect/{page,connect-picker}.tsx`
Eyebrow "MCP", h1, lead, "Copy setup prompt" + hint. Picker: "Pick your assistant" tabs Claude ("Desktop app and claude.ai"), ChatGPT, Claude Code, Codex, Cursor, VS Code with logos (picker:52–69, gliding indicator); segmented "What your assistant can reach": "Course data only" / "With my plans" (:72–82; forced public if web sign-in is off); "✓ Your AI is connected to your account." (:89); panel: "Add it to {name}", description, "Want it to edit your plan? Use With my plans.", code block with "Copy"/"Copied", note, numbered steps (+"Sign in on this site first…" when signed out :125), ChatGPT plan caveat, get_me check, "Or copy this and send it to your agent" prompt. "Things to ask" 4×2 example grid (page:132); "What the connector can reach" list (:145). Code blocks scroll/wrap with long URLs.

### 1.11 Help `/help` — `S/help/page.tsx`
Eyebrow "Help", h1, lead, "Replay the tour", video (`web/public/video/compass-demo.mp4` exists, so shown; controls, muted, poster; silent with burnt-in captions), 7 numbered sections each with a link.

### 1.12 About `/about` — eyebrow "Turing Council", 3 sections, links "Source on GitHub", "DTU Course Analyzer on GitHub", "See also" pills.
### 1.13 FAQ `/faq` — 10 Q&A with links.
### 1.14 Methodology `/methodology` — "On this page" TOC (:36), formula sections (math/code blocks), "The formulas can't be loaded right now…" (:48), source link.
### 1.15 Data `/data` — "How fresh is it" dl (Course information, Grades, Evaluations; "No data yet") (:34), counts + years, "The data status is not available right now…" (:55), Sources, "Licence and credit" CC BY 4.0, error report note.
### 1.16 Privacy `/privacy` — "Updated November 2026", 6 sections; **signed in only** "Your account" block (`account-island-body.tsx:21`; renders nothing signed out): "Download my data", "Delete your DTU Compass account" text, "Your Turing Council account stays…", "Open the council account page", "Your plans could not be loaded…" (:86), "Your shared plans" with per-plan keep checkboxes (:97), confirm checkbox (:116), reauth/failed (:121), "Hold to delete my account" → "Deleting…".
Templates for 1.12–1.16: `C/info-page.tsx:9`.
**Copy conflict:** privacy lead says "we don't set cookies, and there is nothing to sign in to" while the app has sign-in and accounts.

### 1.17 System pages
- `A/not-found.tsx:9`: header+footer, "404", "Page not found", "This page doesn't exist (yet)…", "Go to the front page", "Search the catalogue".
- `error.tsx` ×3 → `C/unavailable.tsx:30`: "Temporarily unavailable", "The course catalogue is not available right now", "It may be loading or updating, which usually takes less than a minute. Nothing is wrong on your side.", "Try again", "Front page" (DA hardcoded in file).
- `A/global-error.tsx:19`: no header/footer; "Something went wrong", "Nothing is wrong on your side.", "Try again", "Front page".
- No `loading.tsx` anywhere; loading is the per-block skeletons above plus link pending sweeps.
- `/random` (redirect, falls back to /search), `/browse` (redirect): no UI.
- Internal, noindex: `/styleguide`, `/styleguide/transition` (design coverage probably not needed).

## 2. SHARED COMPONENTS
"Used" = product files importing it (styleguide-only excluded from count).

| Component | File | Props / variants | States | Used in |
|---|---|---|---|---|
| Button / buttonVariants | C/ui/button{,-variants}.ts(x) | default, outline, secondary, ghost, assistant(=secondary, deprecated), destructive, link; sizes default 40, xs 28, sm 32, lg 44, icon 40, icon-xs 28, icon-sm 32, icon-lg 44; pill | hover, focus ring, press scale, disabled 50%, aria-expanded, aria-invalid | ~20 files: home, search, course, compare, plan, account, approvals, privacy, help, not-found, global-error, course-not-found, tour |
| Badge | C/ui/badge.tsx | default, secondary, outline, success, warning, destructive (dot), neutral, hcai, mmc, as, cse; h24, mono caps | link hover | home, course, compare, CourseCard |
| Input | C/ui/input.tsx | h40 (44 touch) | focus, disabled, invalid, placeholder | search, compare, SearchForm, filters |
| Card, Popover, Tooltip, Tabs (ui/) | C/ui | card default/sm | — | **styleguide only** (not used in product) |
| SearchForm + SearchSubmit | C/search-form{,-submit}.tsx | default, lg | focus, pending sweep (180ms) | home |
| CourseCard | C/course-card.tsx | actions slot | Discontinued, small-sample muted, missing metric, hover lift, morph transition | /search (grid, rows) |
| CourseRow(+Header) | C/course-row.tsx | — | No data, Not published, Hidden, Too few, Pass/fail, No grades…, Discontinued, "small" dot; phone layout | course "Similar" |
| FilterFields | C/filters.tsx | — | checked, disabled 0-count, open group | /search |
| AtAGlance / Week | S/course/[code]/course-glance.tsx | idPrefix, hideSample | see 1.3 | course, compare, home |
| MetricTile | C/metric-tile.tsx | missing: none/hidden/few/passfail | | AtAGlance |
| SampleSize / SmallSampleMarker | C/sample-size.tsx | | normal, small, unknown | course, MetricTile, GradeDistribution |
| GradeDistribution | C/grade-distribution.tsx | hidden, previous, caption | hidden, none, ghost | course |
| WeekGrid | C/week-grid.tsx | | empty, reveal | AtAGlance |
| InfoPopover | C/info-popover.tsx | native popover | open/closed | AtAGlance |
| PrereqGraph | S/course/[code]/prereq-graph.tsx | | empty, dashed, dim | course |
| EmptyState | C/empty-state.tsx | eyebrow, title, actions | | not-found, course-not-found, unavailable, global-error |
| InfoPage, Sections, SeeAlso | C/info-page.tsx | | | about, faq, methodology, data, privacy, help |
| SiteHeader / SiteFooter | C/site-*.tsx | | | 3 layouts + not-found |
| AccountControl, ThemeToggle, LocaleSwitch, HeaderMenu, CommandPill, KeyHint | C/ | | §0 | header |
| CompassMark | C/compass-mark.tsx | full/small, tile | | header |
| CopyButton | C/copy-button.tsx | sm, lg | hidden until hydrated; Copy→Copied 2s | connect, setup, account |
| HoldButton | M/hold-button.tsx | default destructive | idle, holding (fill, 1.2s), draining, armed "Press again to confirm" (5s), done, disabled | planner (delete, discard), account (revoke), approvals, privacy |
| ProgressButton | M/progress-button.tsx | primary, secondary | idle, pending (determinate/indeterminate bar), done (check), disabled | planner, account, report form |
| ConfirmCheck, IconSwap | M/ | | done, done-still | many (copy, plan, explore, tour, board) |
| Switch | M/switch.tsx | | on/off, squash | planner summer terms |
| TabsGlide | M/tabs-glide.tsx | | | connect |
| SegmentedControl, LiquidToggle | M/ | | | **styleguide only** (connect uses native radios with the same look) |
| LiquidIcon | M/liquid-icon.tsx | | filled, pop | explore "More like this" |
| Magnetic | M/magnetic.tsx | | pointer pull, fine pointer only | home, planner start |
| ProgrammeRing | C/programme-ring.tsx | | hatched planned, reveal | planner |
| LinkPending | C/link-pending.tsx | | sweep after 150ms | search, course, compare, cards, rows, graph |
| Confirmed | C/confirmed.tsx | | | account, approvals |
| AskAssistant | C/ask-assistant.tsx | href, studentHref | | home, search |
| AssistantLauncher/Panel | C/assistant-*.tsx | courseCode | §3 | search, course, plan |
| FooterStrip, RevealOnce, CourseTransition/MoveTransition | | decorative | | footer, course, home, board |

## 3. OVERLAYS
| Overlay | Trigger | Contents / states | File |
|---|---|---|---|
| Command palette (modal) | ⌘K / Ctrl+K (ignored while typing elsewhere), "Command" pill | 70% scrim, ≤38rem, top 16vh, one input "Course code, title or topic", "Enter to search", "Esc to close"; **no live results list** | C/command-palette.tsx:32; header-nav.tsx:154 |
| Mobile menu | burger < lg | nav, language, theme; scrim | C/header-nav.tsx:49–111 |
| Account menu | avatar | name, Account, Sign out | C/account-control.tsx:78 |
| MCP banner | every page until dismissed | §0 | C/mcp-banner.tsx:11 |
| Year / term dropdown | "Other years", "Exam term" | list, current marked, ‹ › | course-page.tsx:720–790 |
| Filter value dropdowns | chips | options | search/page.tsx:429 |
| Info popover (≈18rem) | ⓘ on glance tiles | formula/explanation text | C/info-popover.tsx:10 |
| "Add to plan" picker (inline) | course page | states: skeleton pill; "Add to plan"/"Added"; "Plan" select (+"New plan" if <5), "Term" select (12 terms, "(not offered then)"), "Add"; "Added to {plan}." + "Open plan"; "saved in this browser"; "Already in {plan} ({term})."; newer-version / save error; renders nothing if storage unreadable | plan-island-body.tsx:20–150; plan-island.tsx:16 |
| Report form (inline) | "Does something here differ from DTU's own pages?" → "Report a data issue" | "What is wrong?" radios: Schedule (slots, periods, exam), Prerequisites, Grades or evaluations, Something else; "Details (optional)" + "{n} of {max} bytes" (4096); privacy line; "Send report"→"Sending…"→"Sent"; "Thanks — we'll check it."; "Choose what is wrong."; over 4 KB; rate limited (±minutes); unavailable; invalid | report-island-body.tsx:19–177 |
| History popover | planner "History" | ≤50 versions, Current, Restore | planner.tsx:835–860 |
| More popover | planner "More" | Hold to delete | planner.tsx:957–1000 |
| Phone course sheet (bottom drawer) | tap card, phones | §1.6 H | board.tsx:761–872 |
| Add-course combobox | "Add course" | listbox, no match | board.tsx:938 |
| Phone plan bar (fixed) | planner < md | ECTS, checks, jump, undo | board.tsx:188 |
| Compare tray (fixed) | "+ Compare" on /search | §1.2b | explore-island-body.tsx:295–335 |
| Toast/status | explore actions, approvals, planner, copy | **no toast system**: inline aria-live lines (explore status sits in the tray) | — |
| Native confirm / beforeunload | unsaved account change | browser dialog | planner.tsx:211, :249 |
| Assistant dock | /search, /course, /plan; **only signed in AND me.assistant** | pill "Ask the assistant"; "Opening the assistant…" with sweep (Esc cancels); lifts above phone plan bar and compare tray | C/assistant-launcher.tsx:35–80 |
| Assistant panel (non-modal; phones dim + drag-to-dismiss) | dock | "DTU Compass assistant", disclaimer, "Close"; user bubble (purple-blue) / assistant bubble; thinking skeleton; steps "Searching courses…", "Reading course details…", "Reading your plans…", "Checking the plan…", "Changing your plan…", "Asking for your approval…", "Working…"; notes "Stopped.", quota, budget, busy, signed out + "Sign in", off, too long, failed; "Tool: a · b" trace; course links open in new tab; textarea "Your question" (≤4000), Enter sends, Shift+Enter newline, "Send"/"Stop"; Esc closes. Empty = lead only | C/assistant-panel.tsx:50–270 |
| Tour welcome (bottom-left card) | first visit | "New here? A short tour…", "Take a 1-minute tour", "No thanks" | C/tour-welcome.tsx:85–105 |
| Tour spotlight (7 steps) | welcome, "Replay the tour", `#tour` | cut-out ring + card "{n} / 7", "Skip tour", title/body, "Back", "Next"/"Done" (check animation); steps: Explore, "Grades and n", Evaluations, "+ Plan", "Planner and checks", Assistant, "Connect your AI" across /search, course, /plan, /connect; arrows/Enter/Esc | C/tour.tsx:33–175; lib/tour.ts |
| Compare/No-JS notices | | `<noscript>` buttons on /search, message on /plan | |

## 4. DESIGN TOKENS TODAY (`web/app/globals.css`)
Semantic vars in `:root` use `light-dark(light, dark)` (lines 31–156); `[data-theme]` forces (157–161). `@theme inline` (187–269) maps `--x` → Tailwind `--color-x` (`bg-x`, `text-x`, `border-x`).

Brand: `--tc-navy` #030f4f, `--tc-navy-900` #02092f, `--tc-navy-700` #17225d, `--tc-navy-500` #2e386d, `--tc-navy-300` #8187a7, `--tc-navy-100` #dcdde6, `--tc-paper` #f4f4f8, `--tc-lilac` #c3c6ec → Tailwind `navy`, `navy-900/700/500/300/100`, `paper`, `lilac`.

| Var (Tailwind name = var without `--`) | Light | Dark |
|---|---|---|
| --background | #f4f4f8 | #02092f |
| --foreground | #030f4f | #ffffff |
| --card / --card-foreground | #fff / #030f4f | #030f4f / #fff |
| --popover / --popover-foreground | #fff / #030f4f | #17225d / #fff |
| --primary / --primary-foreground | #030f4f / #fff | #fff / #030f4f |
| --secondary / -foreground | #dcdde6 / #030f4f | #17225d / #fff |
| --muted / --muted-foreground | #f4f4f8 / #2e386d | #17225d / #c3c6ec |
| --accent / -foreground | #dcdde6 / #030f4f | #17225d / #fff |
| --glass / --glass-hover | #fff / #fff | #ffffff0d / #ffffff14 |
| --surface-raised | #fff | #17225d |
| --skeleton (no colour utility) | #dcdde6 | #ffffff14 |
| --border / --border-hover / --border-strong | #030f4f1a / #030f4f2e / #030f4f80 | #ffffff1a / #ffffff2e / #ffffff26 |
| --input | #030f4f80 | #ffffff73 |
| --ring | #2f3eea | #6f7bff |
| --focus-shadow (no utility) | #030f4f1f | #02092f99 |
| --shadow-ink-1/2/3 (no utility) | #030f4f0f / 0b / 08 | #00051466 / 4d / 33 |
| --link | #2f3eea | #c3c6ec |
| --success | #12796b | #1fd082 |
| --warning | #8c4840 | #fc7634 |
| --error, --destructive | #8c4840 | #ff8a7a |
| --chart-bar / --chart-fail / --chart-pass / --chart-track | #030f4f / #8c4840 / #12796b / #dcdde6 | #c3c6ec / #fc7634 / #1fd082 / #17225d |
| --chart-1…5 | #030f4f, #2e386d, #8187a7, #12796b, #8c4840 | #c3c6ec, #8187a7, #2e386d, #1fd082, #fc7634 |
| --terrain-lit / -shade (no utility) | #5c6599 / #02092f | #fff / #2e386d |
| --terrain-fail-lit / -shade | #e08a62 / #6e3028 | #ffb48c / #8c4840 |
| --terrain-floor / -edge | #e4e5ee / #02092f33 | #0a1442 / #02092f80 |

Theme-independent: `--cat-programme` #2f3eea, `--cat-foundation` #1fd082, `--cat-elective` #fc7634, `--cat-thesis` #e83f48, each with a light/dark tint (#a1a8f6/#1b29a4, #9aeac7/#12796b, #fec1a4/#8c4840, #f5a9ad/#81294b); `--bit-0` #17225d; `--accent-hcai` #fc7634, `--accent-mmc` #79238e, `--accent-as` #1fd082, `--accent-cse` #2f3eea (utilities `accent-*`); `--glow` #6f7bff (deprecated); `--sidebar*` aliases of card/primary/accent/border/ring.

- **Radius:** `--radius` 1rem. sm .25, md .5, lg 1, xl 1.25, 2xl 1.5, 3xl 2, 4xl 2.5 rem. Buttons are full pills.
- **Spacing:** no custom tokens; Tailwind 4px scale. Card `--card-spacing` 20px (sm 16px).
- **Type:** `--font-sans` Poppins 400–700 (`--font-poppins`, fallback Arial), `--font-mono` JetBrains Mono 500, `--font-heading`. `text-display` 4rem/1/−.03em/700; `text-h1` 2.5rem/2.75rem/−.02em/700; `text-h2` 1.75rem/2.125rem/−.01em/600; `text-body` 1rem/1.625rem; `text-caption` .8125rem/1.125rem/500; `text-label` .75rem/1rem/.1em/500. Utility `label-mono` = mono caps label. `text-xl`/`text-lg` (Tailwind defaults) also used for panel titles.
- **Shadow:** `--shadow-sm` = 0 1px 1px ink1, 0 2px 4px ink2, 0 4px 8px ink3; also md, lg; `--shadow-float` = 0 1px 2px ink1, 0 4px 8px ink1, 0 16px 32px ink2, 0 32px 64px ink3.
- **Motion:** `--ease-out` cubic-bezier(.23,1,.32,1) (default). Utilities: `reveal` 240ms +35ms stagger (cap 5), `reveal-fast` 200ms, `reveal-wipe(-up)` 400ms, `handoff` 200ms, `skeleton` 2.4s shimmer, `tactile` .97 / `-sm` .96 / `-card` .985, `dim-siblings(-hover)` 60%, `glass`, `press-highlight`, `hit-pad` (44px on touch), `rounded-inner`, `edge-fade-x/y`. Component motion in `web/app/motion.css`.
- **Z-index:** no tokens. z-10/20 local; 30 compare tray, phone plan bar, menu scrim; 40 menu panel, assistant dock; 50 palette, drawer, popovers, account menu, tour welcome, skip link; tour spotlight z-60, card z-61 (C/tour.tsx:127,145).
- **Breakpoints:** Tailwind defaults (sm 40, md 48, lg 64, xl 80rem). Phone = <768px; nav collapses <1024px.
- DESIGN.md (repo root) has its own token names (surface, surface-raised, surface-high #2E386D, on-surface-variant, primary, on-primary, focus, error, accent-*); the CSS names above are what the code uses.

## 5. THINGS A DESIGNER WOULD MISS
- **Print:** no `@media print`/`print:` rules found. Nothing to match; printing is unstyled.
- **OG images:** site-wide static `A/opengraph-image.png` (1200×630). Per course, generated (`S/course/[code]/opengraph-image.tsx`): navy #030F4F, mark, code, title (3-line clamp), "Credits {n} ECTS", "Average grade x n = N students"; EN only.
- **Icons:** `A/icon.svg` (navy tile, four tiles + needle), `favicon.ico`, `apple-icon.png`, `public/icon-192/512/maskable-512.png`, `site.webmanifest` (standalone, theme/bg #030F4F). themeColor #030F4F. Brand SVGs in `public/brand` (bit grids, lockups), agent logos in `public/brands`.
- **Skip links:** "Skip to content" (global), "Skip to the course list" (/search).
- **Reduced motion:** global override; no reveals/wipes/scales/magnetic; terrain static; hold-button fill still shows (JS), drain instant; icon swap opacity only; drag tilt off. **Reduced transparency:** translucent popover/card/background surfaces become opaque and backdrop blur is off (globals.css:614).
- **No JS:** dropdowns are `<details>`, filters submit by button, planner shows noscript message, copy buttons absent.
- **Keyboard:** ⌘/Ctrl+K palette; ⌘/Ctrl+Z undo, +Shift redo (planner, :367–378); Esc closes menu/palette/combobox/drag/assistant/tour; tour ←/→/Enter; hold buttons Enter/Space held; combobox arrows.
- **Touch:** 44px min targets on coarse pointers; drag-and-drop is mouse only (phones use the sheet).
- **Locale:** link switch, remembered in localStorage (auto-redirect to /da); DTU text falls back to the other language; numbers/dates localised (da-DK decimals with comma).
- **Term names:** EN Autumn, January, Spring, June, July, August; DA Efterår, Januar, Forår, Juni, Juli, August.
- **Number formats:** ECTS without ".0" (5, 7.5); other metrics 1 decimal (pass rate 0 decimals); grades shown 02 and 00; "Small sample" n<30; "Too few" n<5; hidden ≤3; few evaluation responses <10.
- **Max counts:** compare 4; basket 20; browser plans 5 (account max from server, fallback 20); versions 50; items per plan 100; page 25 results, 20 recommendations; similar 5; course-not-found 5 suggestions / 12 years; zero-results ≤8 filters, ≤3 ways; search 500 chars; display/token name 80; plan title 120; paste 20 000 chars; import file <200 kB; plan link 4 kB; report note 4096 bytes; assistant message 4000 chars; checks list 200.
- **Truncation:** account name (account-control.tsx:100), prereq graph titles, requirement chips, programme name, board course titles (2-line clamp, board.tsx:629,651), phone bar, checks fix labels, course chip titles (course-page.tsx:702), planner file name; course h1 never truncates (wraps anywhere); OG title 3 lines.

### 15 longest DA button / link / checkbox labels
| DA (chars) | DA | EN |
|---|---|---|
| 72 | behold online uden mit navn (titel og beskrivelse forbliver som skrevet) | keep online without my name (title and description stay as written) |
| 63 | Din Turing Council-konto og de AI-assistenter, du har forbundet | Your Turing Council account and the AI assistants you connected |
| 50 | Godkendelser: ændringer, dine agenter har bedt om | Approvals: changes your agents asked for |
| 40 | Download dine data, eller slet din konto | Download your data or delete your account |
| 37 | Spørg Compass AI om disse resultater | Ask Compass AI about these results |
| 32 | Start forfra med kun søgeordene | Start over with just the search words |
| 30 | Tag en rundvisning på 1 minut | Take a 1-minute tour |
| 29 | Lad din AI gennemgå din plan | Have your AI review your plan |
| 29 | Planlæg med din AI-assistent | Plan with your AI assistant |
| 28 | Hent din nuværende plan ind | Bring in your current plan |
| 28 | Forbind din AI med din konto | Connect your AI to your account |
| 28 | Hold for at slette min konto | Hold to delete my account |
| 27 | Sammenlign med andre kurser | Compare with other courses |
| 26 | Spørg om disse resultater | Ask about these results |
| 26 | Tryk igen for at bekræfte | Press again to confirm |

Longest DA sentences that sit beside controls: planner fromTemplateHint/fillHint (~108), connect onboardHint (91), account revokeHint (83).

## Flags that hide UI
`AUTH_ENABLED` off → no sign-in, no account/approvals content, connect forced public. `me.assistant` false or signed out → no assistant dock or "Ask about this course". No approved templates → no "From my programme" card / home starter rail. No embeddings in the dataset → recommendation errors, similar courses hidden. No video file → no /help video (file exists now). `TOUR_COURSE` (default 02105) picks the tour course.

## Not verified
Nothing was rendered. Methodology/FAQ/info body prose not transcribed. lib/i18n.ts keys not listed verbatim above are summarised.
