# Overnight report, 2026-12-11 → 12-12

Feedback round: [issues](2026-12-11-feedback-issues.md) · [plan](2026-12-11-feedback-plan.md).
Every PR was reviewed by a separate agent before merge, and every merge deployed production.

## What is live

| Issue | PR | What changed |
|---|---|---|
| Plan | #183, #184 | Issues, plan, ADR-012 (drop the AI-product look, allow 3D on the landing page) |
| I-1 SEO | #185 | Per-course share image, Organization and Breadcrumb JSON-LD, "grades and evaluations" titles |
| I-2 Unslop | #186 | Shell and course page redesigned |
| I-3 MCP | #187, #189 | `get_me` works for any signed-in caller; display name, approvals and data export over MCP. Your connector now has `plans:read` and `plans:write` (re-adding it fixed the scopes; no Keycloak change was needed) |
| I-4 Explore | #188, #192, #194 | One Explore page at `/search` (`/discover` redirects): plain words become filters, rows with reasons and n. #194 makes Danish "ikke for tungt" / "lav arbejdsbyrde" work |
| I-5 Planner | #190 | Phone layout (vertical timeline, sticky bar, card sheet) and an example plan when it's empty |
| I-7 Landing | #191 | New home page with a 3D grade terrain of a real course |
| I-6 Onboarding | #195 | Skippable 7-step tour (footer: replay), `/help` page with a video slot |

Smoke-tested on production: pages 200, `/discover` → `/search`, per-course og-image, the landing terrain, MCP `get_me` and `parse_search_intent`.

## Waiting for you

- **#196, product video (I-6, I-8), auto-merge on**: 40 s landscape cut for `/help` (3.1 MB) and a 9:16 reel with captions (4.6 MB), no audio stream (checked with ffprobe). The Explore scene was re-shot with "machine learning, autumn, avoid Fridays" (02452 Machine Learning first). Set to auto-merge; `/help` shows it once deployed.
- **#193, launch kit (I-8), draft, do not merge before you look**: 4 A4 flyers (grades and planning, EN and DA, QR codes decoded and checked), 3 Instagram posts, captions EN/DA, a facts list and screenshots for your r/DTU post. A separate agent reviewed it for slop ("ship after fixes"); all 11 fixes are in.

## Your to-do

1. Rename the connector to **Compass** in Claude's connector settings.
2. Try one real plan **edit** from Claude. The launch copy says "search courses and read your plan" until you have; then restore "and edit" (README in `assets/launch/`).
3. Submit `https://compass.turingcouncil.com/sitemap.xml` in Google Search Console.
4. Confirm the Explore thresholds: "light" = workload ≤ 3, "highly rated" = rating ≥ 4.
5. Launch kit: read r/DTU's self-promotion rules (Reddit blocked the agent), test-print one flyer and scan the QR with a phone, get the HoM's approval (D8; the Compass mark is still a draft), write the Reddit post.
6. Look at the new landing page, the tour and the phone planner on a real phone. Agents only used a phone-sized viewport.

## Found and not fixed

- **Explore ranking with tight filters.** "machine learning, not too heavy, autumn" ranks Introduction to Biomedical Engineering and Basic Geotechnical Engineering first: no ML course in autumn has workload ≤ 3, and semantic search always returns the nearest remaining courses, with no "no close match" cut-off. Needs a relevance floor or a "nothing matches all filters, closest are…" message. Worth a session of its own.
- Planner on phones: the issue count is cut off ("2 TO C…").
- Explore island: a stale URL edge case after fast back/forward.
- 3 e2e tests hard-code port 3200, so they fail when agents run on other ports (CI is fine).
- Landing: the caption's reserved space may shift slightly for courses with 8 terms.
- Tour: on the phone planner, the spotlight can end up partly off target when content loads late. Usable.
- Analytics: there is none yet (ADR-001 is Proposed). The tour sends typed events that do nothing until Umami is on the page.
- `/privacy` meta description still says "two preferences"; it was already out of date.

## Why CI kept failing

Every red run was a real regression or a test made stale by the new behaviour, not flakiness:
the Danish button overflowing at 320 px (#186), a stale og:image regex (#185), folded checks on phones (#190), a hover prefetch doubling an API call (#192), and a tour card placed off screen during smooth scroll (#195). Cancelled runs come from `update-branch` after each merge, because `main` requires PRs to be up to date. One keyboard focus-ring test flaked once on `main` and passed on re-run.
