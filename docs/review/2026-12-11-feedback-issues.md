# Feedback round 2026-12-11: expanded issues

Eight items from the maintainer's feedback on the `feat/frontier-redesign` branch, each expanded
into an issue: what is wrong today (with file refs), what "done" means, and what needs a decision.
The implementation plan is in [`2026-12-11-feedback-plan.md`](2026-12-11-feedback-plan.md).

Status legend for open questions: **[DECIDE]** needs the maintainer, **[ADR]** changes an accepted
or proposed decision and needs an ADR or ADR amendment before code.

---

## I-1 · SEO

**Today.** A solid base exists: `robots.ts`, a sitemap with every current course in en/da with
hreflang (`web/app/sitemap.ts`), canonical + alternates (`web/lib/seo.ts`), `generateMetadata` on
every route, `Course` JSON-LD on course pages (`course/[code]/course-page.tsx:1107`), and `noindex`
on search, compare, account and other private pages.

**Gaps.**
1. One static share image for the whole site (`web/app/opengraph-image.png`). A course link pasted
   in Discord, Messenger or Reddit shows the same generic card. `CRS-12` asks for a per-course OG image.
2. No `WebSite` + `SearchAction` (sitelinks search box), `Organization` (Turing Council) or
   `BreadcrumbList` JSON-LD.
3. `/plan` is indexable but missing from the sitemap.
4. `/discover` and `/plan` have no page-specific `openGraph`/twitter metadata.
5. No measured baseline: nobody has checked Search Console coverage, Lighthouse SEO, or the
   rich-result test for the `Course` markup. Indexing problems would be invisible.
6. Content gap for search intent. Students search "02105 DTU", "02105 grades", "02105 eksamen",
   "easy DTU courses", "DTU course evaluations". Titles and descriptions should carry code + name +
   "grades and evaluations"; the Danish locale should use Danish terms (karakterer, evaluering).

**Done when.**
- Every course has a dynamic OG image (`course/[code]/opengraph-image.tsx`, Next `ImageResponse`)
  showing code, title, ECTS, average grade with `n`, in brand style; fallback to the static image
  if data is missing (`CAT-11`: no fake numbers).
- `Organization` and `BreadcrumbList` JSON-LD are emitted and pass Google's rich-result test.
  (No `SearchAction`: Google retired the sitelinks search box in Nov 2024, and `/search` is
  `noindex`.)
- The OG image URL actually serves: `web/proxy.ts:97-105` treats the segment after
  `/course/CODE/` as a year and would 404 `/course/CODE/opengraph-image`; an e2e test fetches it
  and gets a 200 `image/png`.
- `/plan` is in the sitemap; discover and plan have their own OG text.
- Course `<title>`/description follow a tested pattern in both locales.
- A one-page runbook note: submit the sitemap in Google Search Console and Bing Webmaster
  (manual step, needs the maintainer's Google account), and how to check coverage.
- Lighthouse SEO score 100 on home, course, discover, recorded in the PR.

**Not in scope.** Paid search, backlinks campaigns (that is I-8), blog content.

---

## I-2 · "Unslop" the UI

**Today.** The UI carries the stock "AI product" look, and much of it is *required* by
`DESIGN.md:86` ("frontier AI product, think Linear, Vercel, Perplexity"):
- gradient text on the hero h1 (`(home)/page.tsx:40`);
- sparkle icons on every assistant entry (home `:46`, search `:135`, `ask-island-body.tsx:40`);
- a glowing "AI overview" card on search (`search/page.tsx:133`);
- glow shadows and blur in hero-stack, home, assistant launcher, planner, course page, board;
- a glass eyebrow pill with a glowing dot ("For DTU students · by Turing Council", home `:33`);
- the stock landing skeleton: 3 feature cards + 3 numbered steps (home `:69-95`);
- "Example course A, B, C…" placeholder content on the home planner preview (home `:141`).
The copy itself is mostly clean (no "Unlock/Seamless/Supercharge", no emoji).

**What "slop" means here** (checklist the fix is measured against; based on the local
`emil-design-eng` and `apple-design` skills):
- decoration that carries no information: glows, aurora, gradient text, blurred placeholder
  shapes, pulsing dots, sparkle icons standing for "AI";
- generic structure: eyebrow pill → gradient headline → 3 cards → 3 steps → CTA;
- fake or placeholder content where real data exists (DTU has 1,000+ real courses);
- uniform rounded glass cards everywhere, so nothing has hierarchy;
- copy that describes the product instead of showing it.

**Done when.**
- Key pages (home, search/explore, course, plan) pass the checklist above in a before/after
  review (screenshots at 1440 and 375, dark theme, plus one light-theme check per page, stored in
  `docs/design/img/`). Other pages get a quick pass, no screenshot set.
- Real data replaces placeholders wherever the API has it (e.g. the home planner preview uses a
  real programme template or real course codes).
- Assistant entry points use a plain, specific label ("Ask about this course") and no sparkle.
- `DESIGN.md` is rewritten so it no longer *mandates* the AI-product look; `docs/design/README.md`
  rules ("calm and dense", `UX-06`) are restored as the tone.
- WCAG checks (`tests/tokens.test.mjs`) still pass.

**[ADR]** This reverses part of ADR-011 / `DESIGN.md` (aurora, glass everywhere, glow, sparkle).
Needs an ADR-011 amendment. I-7 (landing) is the one place allowed to be expressive.

---

## I-3 · Make MCP actually work for signed-in users

**Today — likely root cause of "sign-in works but I can't edit".** `/mcp` lists user tools only
when the token carries `compass.plans.read`/`compass.plans.write` (`backend/dtuca/api/mcp.py:120`,
`backend/dtuca/auth.py:399`). Those scopes are *optional* client scopes in Keycloak
(`identity/tofu/README.md:86`). If the client doesn't request them, or it is a CIMD client
registered before the scopes existed (the identity README warns about exactly this), the token has
no Compass scopes: sign-in succeeds, the user tools are hidden, and the client sees the same 11
tools as `/mcp/public`. The DTU Compass connector in the maintainer's own Claude session shows
exactly those 11 public tools and no `get_me`/`get_plan`/`edit_plan` (that also matches a client
pointed at `/mcp/public`, so this is a hypothesis until step 0 below confirms it). Calling a hidden
tool returns `insufficient_scope` as a normal HTTP 200 tool result (a deliberate choice,
`mcp.py:12`), and its hint says "Create a token with that scope" (`registry.py:298`), which is
advice for personal tokens and useless to an OAuth user. Tool docs say "Needs a personal access
token" too. So it fails quietly *and* misleads.

**Second gap — parity.** Even with the right scopes, MCP can do less than the web:

| Capability | Web | MCP today |
|---|---|---|
| Read/edit profile (programme, start term, locale) | yes | yes (`update_me`) |
| Display name | yes | no |
| List/read/create/edit/undo account plans | yes | yes, if scoped |
| Share or delete a plan | direct | only creates a 24 h approval request |
| See pending approvals | `/approvals` | no |
| Personal tokens, connect | `/account` | no |
| Export my data | yes | no |
| Delete my account | yes | no |
| Browser-local plans (up to 5) | yes | invisible to MCP |
| Discover basket / interests | localStorage | not stored, not reachable |
| Star a plan | not built | not built |

**Done when.**
0. *Root cause reproduced, not assumed.* Check the connector URL (`/mcp` vs `/mcp/public`), decode
   a real token's `scope` and `aud`, and list the CIMD clients in Keycloak. Write down what was
   found before fixing.
1. *Root cause fixed and proven.* A signed-in Claude and ChatGPT connector see and use the user
   tools end to end (list plans, edit one, see it change on the web). Fix options:
   - server side (this repo): `get_me` needs no scope for any signed-in caller, so a user can
     always see who they are and which scopes they have (it already returns `scopes`,
     `my_plans.py:428`); OAuth callers get a correct hint ("reconnect and grant
     compass.plans.write") instead of the PAT advice; tool docs stop saying "personal token only";
   - for OAuth tokens missing a scope, answer with the MCP-spec HTTP 403 `insufficient_scope` +
     `WWW-Authenticate: Bearer scope=…` so compliant clients re-authorise (step-up). This reverses
     the 200-result choice in `mcp.py:12` and ADR-010's deferral (`:116`);
   - identity side (`identity` repo, OpenTofu, maintainer's call per the `infra/` rule): CIMD
     clients (Claude) aren't Tofu-managed, so per-client defaults don't reach them, and making the
     scopes realm-default would leak Compass scopes into every council app's tokens. Likely fix:
     delete stale CIMD clients so they re-register with the current scope list, and confirm the
     client's scope request includes `compass.plans.*`.
2. *An automated test* that mints a token like Keycloak does (with and without scopes) and asserts
   the tool list, the 403 step-up, and an `edit_plan` call (`AGT-13` parity test extended).
3. *Parity extended* (see [DECIDE] below) so an agent can do what the signed-in user can,
   via the tool registry (`AGT-05`, no MCP-only code).
4. *"And beyond"*: most obvious extras already exist (`get_plan(diff_against_*)` is a plan diff,
   `search_courses`/`recommend_courses` with `fits_terms`/`prereqs_met` is "fill this term",
   `get_courses` is compare). The real gap is discoverability: tool descriptions and the
   server `instructions` should teach agents these recipes ("to fill a term, call …"). New tools
   only where a recipe needs more than two calls. The discover basket stays the plan (`REC-07`).
5. `/connect` tells users which scopes to grant and how to check the connector works (ask it to
   run `get_me`).

**[DECIDE] Which web-only actions open to MCP.** `02-architecture.md §5.3` keeps some actions
web-only on purpose: the human check, actions that are irreversible or expose all of a user's
data (`ACC-04`), credentials, and consent/identity. The maintainer says MCP should do
*everything*. **This proposal declines part of that request**, on purpose. Proposal:
- open: display name, list pending approvals (read);
- open only if the maintainer accepts reversing the `ACC-04` reason: export my data as JSON;
- open with friction: share/delete stay approval-gated but the agent can see the request's status
  and hand the user the one-click approval link;
- keep web-only: deciding approvals (an agent approving its own request defeats the gate),
  creating personal tokens (an agent minting its own long-lived credentials), deleting the account.
Needs the maintainer's yes and an ADR amending §5.3 / `AGT-08` (and ADR-010 for the 403 step-up).

**[DECIDE] Identity-repo change.** Any Keycloak change lives in `Turing-Council/identity` and
applies to production on merge; the maintainer does it or approves it.

**[DECIDE] Local plans.** Browser-local plans are invisible to agents. Proposal: when a signed-in
user has local plans, the planner offers a one-tap "Sync to account" (already exists as
"Import as new plan"; make it prominent) so agents can reach them.

---

## I-4 · Course exploration feels static

**Today.** `/search` is a server-rendered GET form with a results list and pager; the "AI overview"
is a link. `/discover` is the recommender: you build a basket, it re-ranks, shows reasons, "weak
match" and "unlocked" sections. Both wait for the user to type; nothing is suggested up front,
nothing reacts to who you are, and the result cards are a uniform list.

**Expanded problem.** Students arrive with vague intent ("something with ML, not too heavy,
autumn, fits my Tuesday"). The UI asks them to translate that into filters first. It never says
"here is what people in your programme usually take", "these fit the gaps in your plan", or
"this course is new / changed a lot this year".

**Done when (proactive exploration).**
- The page opens with content, not an empty form: rows built from data the API has *today*.
  Buildable now:
  - "Fits your plan" (if a plan or profile exists: `fits_terms`, `prereqs_met`);
  - "Highly rated, light workload" (evaluation + workload, each with `n`);
  - "In your study line" (study-line tags);
  - "More like your basket" (existing recommender).
  Needs new data, so out unless added to the pipeline first (`CAT-11`): "Popular with your
  programme" (no enrolment-by-programme data), "New this year / big change" (no first-offered
  field or release diff tool). Each row says why it is shown. Anonymous users get the
  plan-free rows.
- **Intent → filters.** A sentence like "something with ML, not too heavy, autumn, fits my
  Tuesday" becomes visible, editable filter chips (via the assistant or a registry tool), not a
  hidden prompt. Agents get the same tool.
- Typing updates results live (debounced, no submit button); cards have "more like this" /
  "not this" that adjust the chips.
- Every course card has one-tap "+ Plan" and "Compare", and the compare tray persists.
- **Visual redesign**, not just new rows: results with hierarchy (a featured top match, denser
  rows below), grade/workload visible on the card without opening it, and the I-2 anti-slop
  checklist applied. Before/after screenshots at 1440 and 375.
- Motion: results re-order with a short layout transition (opacity/transform only, off under
  reduced motion).
- No new numbers invented; every rating shows `n` (`UX-05`).
- Works at 320 px.
- Each new row is a registry tool or a parameter of `recommend_courses`, so agents get the same
  "proactive" rows (`AGT-05`).

**[DECIDE] (early, it shapes everything else)** Merge `/search` and `/discover` into one
"Explore" page, or keep two? Proposal: one Explore page (search box on top, proactive rows when
the query is empty, results when it is not); `/search` and `/discover` redirect. Fewer places to
learn.

**[DECIDE]** Any row that needs new pipeline data (above): add the data, or drop the row.

---

## I-5 · Course plan: mobile UX and an empty-state preview

**Today.** `planner.tsx` (1,239 lines) + `board.tsx` (855 lines). On phones: one column, no
prerequisite/clash connectors (`board.tsx:492`), a per-day list instead of the week table, checks
pushed to the top. No horizontal scroll, but the maintainer reports the UX is "really bad". The
empty state (`Start`, `planner.tsx:892`) offers template / blank / import, and the template card
is hidden in production until a template is approved, so most new users see two plain buttons and
no idea what a plan looks like.

**Needs a real audit first.** Record the planner on a 375 px phone (and a real device): add a
course, move it between terms, set a status, read checks, undo. List each failure. Note: there
is no drag anywhere; moving already works through the card's "Move to…" action
(`board.tsx:277`, WCAG 2.5.7), so the problem is presentation and flow, not a missing action.
Likely candidates: small tap targets; toolbar overflow; checks pushed above the board so the
plan starts off-screen; dial and toolbar eat the first screen; card actions hidden in an inline
expander that pushes the page around; dialogs not sized for phones; keyboard covering inputs.

**Done when.**
- Mobile layout designed for the phone, not squeezed (layout picked after the audit, see
  [DECIDE]); card actions (existing "Move to…", status, grade, remove) open in a bottom sheet
  instead of expanding inline; sticky compact ECTS summary; checks as a collapsible summary with
  counts.
- Tap targets ≥ 44 px; no hover-only controls; inputs don't zoom (font ≥ 16 px) — see the local
  `mobile-native` skill.
- Empty state shows a **preview**: a read-only example plan rendered with the same board, with
  "Start from this" / "Start blank" / "Import". Also shown when no templates are approved
  (production today, `planner.tsx:964`). Source: one fixed example plan of real course codes
  (e.g. a typical first year of a common BSc programme), stored as a fixture the way ADR-005
  stores starter templates, labelled "Example", validated by `validate_plan` in a test so it
  never shows clashes. Not "Example course A".
- Playwright tests at 375×812 for add, move, status, undo; screenshot diff kept in
  `docs/design/img/`.
- `UX-01`/`UX-02` still hold (keyboard, contrast, 320 px).

**[DECIDE]** Phone layout: one term at a time with a term switcher, or a vertical timeline of all
terms. The audit's findings feed this; proposal: vertical timeline with collapsed past terms
(keeps the whole-degree view, no hidden state).

---

## I-6 · Onboarding (skippable) + "how to use" + a demo video

**Today.** No first-run flow, tour or "seen" flags. Help lives in static pages (FAQ, methodology,
about, data, connect). The maintainer's reference is the myfood app's guided tour
(`myfood/src/web/ui/components/tour.ts`): a spotlight that highlights one UI zone at a time
(selector + fallback selector), a small card with title, one-sentence body, "n / total", next/back
and skip, switching tabs as it goes.

**Done when.**
- First visit shows a small, dismissible welcome (not a modal wall): "Take the 60-second tour" /
  "Skip". Skipping is remembered (`localStorage`, functional storage only, so no consent banner
  needed; check with `PRIV-*`/`FDB-03`).
- The tour spotlights real zones, in order: search / command palette → a course page's grade chart
  and `n` → evaluations → "+ Plan" → the planner board and checks → the assistant dock →
  connect your AI (MCP). Each step: one sentence, what to do, not marketing.
- The tour works on phone and desktop (selectors per breakpoint, fallback selectors like myfood),
  is keyboard-operable, has a visible skip on every step, respects reduced motion, and is in
  en/da.
- It can be replayed from the footer/help menu ("How to use Compass").
- A "How to use" page (`/help` or extend `/faq`) with short sections and the video.
- **Video**: a 30–60 s product video made with `/brag` (on this model it runs as `/brag-slim`),
  **no audio**: the exported MP4 has no audio stream at all (brag-slim can add sound effects even
  with `--no-music`; strip with `ffmpeg -an` and check with `ffprobe`). Captions are burned in so
  it works muted. Exported as
  MP4 (landscape for the site, vertical 9:16 cut for Instagram/TikTok, reused in I-8). Hosted
  under `web/public/` with a poster frame, lazy-loaded, size budget ≤ 4 MB for the web cut.
- Tour step completion is measured with the existing analytics (`ADR-001`) — no new tracker.

---

## I-7 · Landing page, done properly and more 3D

**Today.** Home is a split hero: gradient headline, search, "Ask the assistant" sparkle pill, and
on the right a CSS-only tilted stack of three glass cards in an orbit ring (`hero-stack.tsx`),
`hidden lg:block`, so phones and tablets get no visual. Two of the three cards are blurred
placeholder shapes; the only motion is a 60 s orbit spin. Below: three feature cards, three steps,
a planner mock with "Example course A/B…". `DESIGN.md` also promised a marquee, staggered reveal
and a shader background; none were built. "Constellation" appears nowhere in the code; this doc
assumes it means the hero orbit and card stack (to confirm with the maintainer).

**Done when.**
- The maintainer asked for a **fresh Opus sub-agent acting as the designer**, briefed only with
  the goal and "it should feel more 3D", free to make its own design decisions (no constraint
  list handed to it). Its output: a design rationale, the implemented page, screenshots at 1440
  and 375 in both themes.
- After it finishes, the result is checked (not constrained up front) against the repo's hard
  rules: performance budget (`PERF-03`), CSP (ADR-002), reduced motion, WCAG, `CAT-11` (no
  invented numbers), works on phones, and the I-2 anti-slop checklist. Anything that breaks them
  goes back to the designer as feedback.
- Numbers: home LCP ≤ 2.5 s on a throttled mid-range phone profile; the 3D code is not in the
  first-load JS (loaded after first paint); a static fallback renders on low-end Android,
  reduced motion and `saveData`.
- The hero has a real visual on phones too.

**[ADR] — approve before the designer starts.** "More 3D" likely needs WebGL or a 3D library
(three.js / react-three-fiber), which ADR-011 forbids. Amend ADR-011 up front so the designer is
free and its work isn't blocked afterwards: WebGL/3D allowed on the landing page only,
lazy-loaded after first paint, skipped under reduced motion / `saveData` / low-power, static
fallback, budgets above. The maintainer approves the amendment.

---

## I-8 · Promote it

**Today.** Nothing in the repo: no flyers, posts or launch plan. Brand assets exist
(`assets/brand/`), and the local `tc-brand` skill makes on-brand TC media. The mark is still
"draft, pending approval by TC's Head of Marketing & Communications" (`docs/design/README.md:19`).

**Launch-readiness gate.** No promotion before: the redesign is on `main` and in production,
MCP sign-in edits work (I-3), and the mobile planner is fixed (I-5). A flyer that sends students
to a broken phone planner wastes the launch.

**Expanded scope.**
- **Flyers for DTU campus**: 2 variants, A4, print-ready PDF, in English and Danish. One message
  each, a real screenshot, a QR code with a UTM tag, the TC mark. Tied to real moments: course
  registration ("check grade distributions before you pick") and planning ("plan your degree").
- **Instagram**: 3 feed posts (1080×1350) + the vertical video from I-6 as a reel/story.
- **Reddit** (r/DTU): a plain, first-person post from a student who built it, what it does, the
  data source and methodology, open source link, asking for feedback. No marketing voice, no
  emoji, no "🚀". Check the sub's self-promotion rules first. An agent-written first-person post
  is itself the AI-feel risk, so the agent hands over a facts list and screenshots and the
  maintainer writes the post.
- UTM tags on every link: QR codes, Instagram bio/link, Reddit.
- Other channels (LinkedIn, Facebook groups, Discord, newsletter) are out of this round.
- **Copy rules (anti-slop)**: specific claims from the product ("grade distributions for 1,000+
  courses with sample sizes"), student voice, no hype words, no emoji walls, no AI stock imagery;
  every visual is a real screenshot or the brand bit-grid.
- UTM tags per channel so the analytics (`ADR-001`) show which channel works.

**Done when.** A launch kit folder (`assets/launch/`) with print PDFs, social images, video cuts,
and a copy doc with every post's text, reviewed by the maintainer.

**[DECIDE]** Posting, printing and putting up flyers are done by humans (publishing on the
maintainer's accounts needs their explicit go). The TC Head of Marketing likely has to approve
the mark and the material first. Launch timing: before spring 2027 course registration?

---

## Cross-cutting

- **Order matters.** I-2 (unslop) and I-7 (landing) change the look; I-6's tour and video and
  I-8's screenshots must be made *after* them, or they show the old UI.
- The redesign branch ships to `main` in one PR (ADR-011). These items land on
  `feat/frontier-redesign` before that PR.
- `DESIGN.md` must be updated with I-2 and I-7, or the next agent will rebuild the slop.
