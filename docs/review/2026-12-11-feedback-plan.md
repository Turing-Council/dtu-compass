# Feedback round 2026-12-11: implementation plan

Plan for the eight issues in [`2026-12-11-feedback-issues.md`](2026-12-11-feedback-issues.md)
(I-1 … I-8). Reviewed once by a separate Opus agent; its findings are folded in.

Work runs in reviewed phases: each work package (WP) is one GitHub issue on the "DTU Compass"
project, one implementer sub-agent, one separate reviewer sub-agent, one PR. I check every
review before merging.

## Ground rules for every WP

- **Branches (updated 2026-12-11).** The frontier redesign already reached `main` on 2026-12-06
  (#174), so there is no integration branch. Every WP opens a PR to `main` with **auto-merge**
  (squash), as the maintainer asked; every merge deploys production (ADR-008), so each PR must
  leave the site coherent on its own, and I smoke-test after merges. `main` requires the PR to be
  up to date, so after each merge I run `gh pr update-branch` on the waiting PRs. Regenerate
  `web/openapi.json` with `just gen-openapi` after backend tool changes (never hand-merge
  generated files).
- **CI time.** CI takes about 4 minutes. Implementers run lint, typecheck and unit tests locally,
  but leave Playwright e2e to CI (it saves disk and avoids port clashes) unless their change is
  e2e-only.
- **Spec first.** Each WP brief names its requirement IDs and the ADR it depends on. Conflicts
  stop and come back to me (AGENTS.md).
- **Tests.** Behaviour changes ship with tests; bug fixes start with a failing test. `just lint
  test` green before review. `domain/` stays ≥ 90 %.
- **Bundle.** The first-load JS budget is 152 KB; `/discover` and `/search` already sit at
  ~151 KB. Keep `cn`/tailwind-merge out of new client code (use `button-variants.ts`), put heavy
  code behind `dynamic()`, and record bundle numbers in every web PR.
- **Shared files.** `i18n.ts` (2,053 lines), `e2e/mock-api.ts` and `tests/tokens.test.mjs` are
  touched by almost every web WP. Implementers append i18n keys in their own block at the end of
  each locale and never reorder. File ownership per WP is listed below and enforced at review
  time.
- **Parallel agents.** Each agent shifts Playwright ports locally (3200/8100 clash) and never
  commits the shift. At most 3 agents at once; the disk is nearly full, so reuse worktrees,
  delete `web/.next`, and remove worktrees after push.
- **PR titles**: types feat/fix/refactor/docs…, scopes api, domain, catalogue, pipeline, mcp,
  web, infra, ci, docs, deps.
- **Models and skills.** Implementers: Sonnet (medium/high) for contained work, Opus (medium)
  for design or cross-cutting work; they load `ponytail:ponytail`. Reviewers are separate agents.
  **Exception: WP-E's designer** is a fresh Opus agent with no ponytail and no extra rules, as
  the maintainer asked.

## Phase 0: decisions (maintainer)

| # | Decision | Proposal | Blocks |
|---|---|---|---|
| D1 | Amend ADR-011: drop the mandated "AI product" look (aurora, glow, gradient text, sparkle), **and** allow a 3D library/WebGL on the landing page only, with guardrails (lazy, fallback, budgets, CSP checked) | Yes to both; I draft the amendment | WP-D, then E/F/G2/H |
| D2 | Which web-only actions open to MCP | Open display name and list approvals; export only if `ACC-04` is reversed; keep approval decisions, token creation and account deletion web-only | WP-A2 |
| D3 | OAuth missing scope: HTTP 403 step-up instead of a 200 tool result | **Only if A1's diagnosis shows it is needed**; unscoped tokens never see user tools, so it rarely fires | WP-A1 |
| D4 | Identity-repo (Keycloak) change, if diagnosis needs it | The maintainer does it or approves it; it applies to production on merge | WP-A1 |
| D5 | Merge `/search` + `/discover` into one Explore page | Yes, with redirects and no redirect chains | WP-G2 |
| D6 | Phone planner layout | Decided after H's audit step; proposal: vertical timeline | WP-H |
| D7 | "Constellation" = hero orbit + card stack? | Confirm | WP-E |
| D8 | Promotion: who approves (TC Head of Marketing?), who posts, launch date | Maintainer | WP-K |
| D9 | Edits to `auth.py` (WP-A1 touches auth code, an AGENTS.md hard limit) | Maintainer's explicit go, recorded in the issue | WP-A1 |

### Decisions taken (maintainer, 2026-12-11)

- **D1 — yes.** Drop the AI look; allow 3D on the landing page.
- **D2 — the AI does everything except creating personal tokens and deleting the account.**
  That opens display name, list *and decide* approvals, and data export (reverses the `ACC-04`
  reason). Consequence: an agent can approve its own share/delete requests, so for agent callers
  the 24 h owner approval no longer guards anything. WP-A2's ADR records this.
- **D3 — yes**, if A1's diagnosis shows the step-up is needed.
- **D4 — yes, make the Keycloak changes that are needed**, but a separate sub-agent reviews every
  identity-repo change before it is applied.
- **D5 — yes**, one Explore page.
- **D6 — open**, decided after WP-H's audit step.
- **D7 — yes**, "constellation" = hero orbit + card stack.
- **D8 — the maintainer talks to the TC Head of Marketing directly.** WP-K waits on that.
- **D9 — approved**: WP-A1 may edit auth code.

## Work packages

### WP-A1 · MCP: make sign-in edits work (I-3), `fix(mcp)` → `main`
- **Step 0, diagnose**: check the connector URL (`/mcp` vs `/mcp/public`), decode a real token's
  `scope`/`aud`, and list the CIMD clients (a read-only Keycloak check with the maintainer).
  Write the finding into the PR.
- `get_me` becomes callable by any signed-in caller with no scope. OAuth callers get a correct
  missing-scope hint ("reconnect and grant compass.plans.write"). Tool descriptions stop saying
  "personal token only".
- If D3 = yes: 403 `insufficient_scope` + `WWW-Authenticate: Bearer scope=…` for OAuth tokens,
  plus the ADR-010 amendment (`:116`) in the same PR.
- Tests: token with/without scopes → tool list, (403), and an `edit_plan` round trip (extends
  `AGT-13`).
- An identity change, if needed, is a separate PR in `Turing-Council/identity` (D4: approved). A
  separate reviewer sub-agent checks it before it is merged, because merging applies it to
  production.
- **Done**: real Claude **and** ChatGPT connectors each edit a plan, and the change shows on the
  web.

### WP-A2 · MCP parity + agent recipes (I-3), `feat(mcp)` → `main`, after A1 and D2
- Registry tools opened per D2 (no MCP-only code, `AGT-05`). Update the capability matrix in
  `02-architecture.md §5.3`, and write an ADR for the §5.3 / `AGT-08` change.
- The server `instructions` and tool descriptions teach the recipes: fill a term
  (`recommend_courses` + `fits_terms`/`prereqs_met`), diff a plan
  (`get_plan(diff_against_*)`), compare (`get_courses`), hand over an approval link.

### WP-B · SEO (I-1), `feat(web)` → main
- **Files**: `course/[code]/opengraph-image.tsx`, `web/proxy.ts` (OG exemption), `sitemap.ts`,
  `lib/seo.ts`, the JSON-LD component, the `generateMetadata` blocks.
- Per-course OG image (`ImageResponse`, brand style, `n` shown, static fallback when data is
  missing). Exempt `opengraph-image` from the course/year handling in `web/proxy.ts`. An e2e test
  fetches the image and gets a 200 `image/png`. Check it renders under the production CSP and
  runtime.
- `Organization` + `BreadcrumbList` JSON-LD (no `SearchAction`); `/plan` in the sitemap; OG text
  on discover and plan; en/da title and description patterns with a unit test.
- Runbook note: Search Console + Bing submission (manual, on the maintainer's account).
- Lighthouse SEO and the rich-result test recorded in the PR. Re-measured in Phase 5, because
  E and G2 rewrite home and discover afterwards.

### WP-D · ADR-011 amendment + DESIGN.md rewrite (I-2, I-7), `docs:` → main
- Amendment text per D1. Allow "a 3D library" generally, without naming one, and list the CSP
  facts a 3D page must respect: no `worker-src`/`blob:`/`'wasm-unsafe-eval'` today, and
  `connect-src 'self'`, so no CDN models or HDR files unless the CSP changes in the same PR.
- `DESIGN.md`: remove the "frontier AI product" mandate. Add the I-2 anti-slop checklist as
  Do/Don't rules. Keep the tokens, type, `n` rules and contrast rules.
- Small, merged first, so every later agent reads the new rules.

### WP-F · Unslop the shell and shared components (I-2), `refactor(web)` → main, alone
- **Files**: `globals.css` (the global aurora at `:260`, `--glow` and other token cleanup),
  `site-header`/`header-nav` (styling only), `site-footer`, `ask-assistant.tsx`,
  `assistant-launcher`, `search-form.tsx` (styling only), the course page, the info pages, and
  `connect/page.tsx` (including the scope/"run get_me" copy from I-3).
- Remove sparkle icons, glow and gradient text; replace placeholder content with real data.
- Before/after screenshots of the course page and shell (1440/375, dark + one light check).
- Runs **alone** because it owns the shared files E and G2 import.

### WP-G1 · Explore backend (I-4), `feat(api)` → `main`
- Row parameters on `recommend_courses` (or a thin wrapper tool) for rows buildable today: fits
  your plan, highly rated + light workload, study line, more like your basket. Each result says
  why it was picked.
- Intent → filters: first check whether the existing tools (`parse_study_planner_text`,
  `search_courses` params) already cover it. If a new tool calls an LLM, check `COST-*` first.
- Rows that need new data become a separate pipeline issue (or are dropped, D-note in I-4).

### WP-G2 · Explore UI (I-4), `feat(web)` → main, after F, G1 and D5
- **Files**: `(search)/search`, `(site)/discover`, `course-card`, `header-nav` (nav entries),
  `search-form.tsx` (live behaviour), `v1-redirects.ts`, and the `/browse` and `/recommender`
  routes. It also updates the sitemap and metadata from WP-B for the merged route.
- One Explore page; old URLs redirect without chains.
- Proactive rows from G1, each saying why it is shown. Intent → visible, editable chips. Live
  results; "more like this" / "not this"; one-tap + Plan / Compare; persistent compare tray.
- Visual redesign with hierarchy plus the anti-slop checklist; layout transitions within the
  reduced-motion rules. Prefer server components; record the bundle (this route is at the
  budget edge).

### WP-E · Landing page by a fresh Opus designer (I-7), `feat(web)` → main, after F (parallel with G2)
- **Brief, as the maintainer asked**: the goal (make the DTU Compass landing page properly; the
  current hero feels half done) and "it should feel more 3D". No constraint list and no
  ponytail. It reads the repo itself.
- **Outputs requested** (deliverables, not constraints): a short design rationale, the
  implemented page, and screenshots at 1440 and 375 in both themes.
- File ownership is enforced at review time, not in the brief.
- A separate reviewer then checks the hard rules: bundle (3D code is `dynamic()`, not first
  load), CSP, home LCP ≤ 2.5 s throttled, reduced motion, `saveData` / low-end Android fallback,
  WCAG, `CAT-11`, phones, and the anti-slop checklist. Failures go back to the **same** designer
  as feedback.

### WP-H · Planner on phones + empty preview + unslop (I-5, I-2), `feat(web)` → main
- **Step 0, audit** (replaces a separate audit WP): drive the planner at 375×812 and 320 in the
  in-app browser: add, move, status, grade, checks, undo, import, empty state. Record screenshots
  and a ranked failure list in `docs/review/`. **Stop for D6.**
- Phone layout per D6. Card actions (the existing "Move to…", status, grade, remove) open in a
  bottom sheet. Sticky ECTS summary; collapsible checks. Tap targets ≥ 44 px; inputs ≥ 16 px
  (`mobile-native` skill).
- Empty-state preview: one example-plan fixture of real courses (ADR-005 storage pattern),
  validated in a test, labelled "Example", with Start from this / blank / import.
- "Import as new plan" made prominent for signed-in users with local plans (from I-3).
- Anti-slop pass on the planner and board (glowing nodes, `board.tsx:244`), with 1440
  dark/light screenshots.
- Playwright at 375×812: add, move, status, undo.

### WP-J · Product video with /brag, no audio (I-6, reused in I-8), alone
- Run `/brag --no-music` (it runs as brag-slim on this model) **after E, F, G2 and H are merged**, so it shows the final UI.
- Produce a landscape cut for the site and a 9:16 cut for Instagram, with captions burned in.
- Strip audio with `ffmpeg -an`, then check with `ffprobe` that there is no audio stream. The
  web cut is ≤ 4 MB, with a poster frame.
- It runs alone because Hyperframes rendering and the disk don't mix with a parallel
  build + Playwright.

### WP-I · Skippable tour + "How to use" (I-6), `feat(web)` → main, after J
- **The tour.** It is a spotlight tour modelled on myfood's `tour.ts`: steps with selectors and
  fallback selectors, `n / total`, next/back/skip. It runs on the final markup.
  - **Steps:** search → course grades with `n` → evaluations → + Plan → planner and checks →
    assistant → connect your AI.
  - **Crossing routes.** It spans routes, unlike myfood's single-page tabs. The step is kept in
    `sessionStorage`, and it uses one fixed demo course.
- **Bundle.** The welcome prompt is a tiny island. The tour code loads with `dynamic()` on
  click, because `/search` and `/discover` have about 1 KB of headroom.
- **Behaviour.**
  - Skip is remembered in `localStorage` (functional storage; confirm against
    `PRIV-*`/`FDB-03`).
  - The tour can be replayed from the footer.
  - It works in en/da, by keyboard, with reduced motion, and with phone and desktop selectors.
  - Step events go through the existing analytics (ADR-001).
- **Help page.** A `/help` page (or a FAQ section) with short sections and the WP-J video,
  lazy-loaded.

### WP-K · Launch kit (I-8), `assets/launch/`, no code, after the launch gate
- **Launch gate**: the redesign is live, MCP edits work (A1), and the phone planner is fixed (H).
- **Made with the `tc-brand` skill:**
  - 2 A4 flyers (EN + DA) as print-ready PDFs, with real screenshots and a QR code with UTM;
  - 3 Instagram posts (1080×1350) plus the 9:16 video;
  - UTM tags on every link.
- **For the r/DTU post**, the agent hands over a facts list and screenshots, and the maintainer
  writes it.
- A separate agent does an anti-slop review against the I-8 copy rules before the maintainer
  sees anything.
- Printing, posting and approvals are done by humans (D8). Nothing is posted on the
  maintainer's accounts by an agent.

## Phase 5: final check (no integration PR)

Every WP merged on its own, so the final pass covers integration only: a screenshot set of the
key pages (F's shell change touches every page), the bundle table, Lighthouse (SEO re-measured on
home and Explore), a full e2e run, and a production smoke test.

## Order at a glance (up to 4 agents at once; disk is the limit)

```
D1–D9 decisions (maintainer) ──────────────────────────────────────────────┐
Batch 1  {A1 (mcp→main), B (SEO), D (ADR+DESIGN.md)}                        │
Batch 2  {F (shell unslop, alone on shared files), G1 (api→main), H step 0} │
Batch 3  {E (landing designer), G2 (Explore UI)}         ← after F, D5      │
Batch 4  {H (planner, after D6), A2 (after D2)}                             │
Batch 5  J (video, alone)                                ← final UI         │
Batch 6  I (tour + /help)                                ← after J          │
Phase 5  redesign PR → main (maintainer's go), smoke test                   │
Phase 6  K launch kit                                    ← launch gate ─────┘
```
