# Architecture Decision Records (ADRs)

Short, immutable records of significant technical choices made during DTU Compass v2 development. Copy [`000-template.md`](000-template.md) for each new decision.

| ID | Title | Status | Date |
|---|---|---|---|
| [000](000-template.md) | ADR Template | Template | 2026-11-21 |
| [001](001-usage-analytics-and-interaction-tracking.md) | Usage analytics and interaction tracking | Proposed | 2026-11-21 |
| [002](002-content-security-policy.md) | Content Security Policy for the web app | Accepted | 2026-11-29 |
| [003](003-multi-period-course-spans.md) | Multi-period course spans | Accepted | 2026-11-29 |
| [004](004-embedding-model.md) | Embedding model for semantic search and recommendations | Accepted | 2026-11-29 |
| [005](005-starter-template-storage.md) | Starter templates are `plan` rows | Proposed | 2026-11-29 |
| [006](006-internal-client-ip-forwarding.md) | Web forwards the client IP to the API with a shared secret | Accepted | 2026-11-29 |
| [007](007-database-placement.md) | Postgres stays in the compose app, backed up by Dokploy to R2 (addendum: WAL-G archiving, restore drill) | Accepted | 2026-11-29 |
| [008](008-deploy-on-merge.md) | Deploy to production on every merge to `main` | Accepted | 2026-11-29 |
| [009](009-sentry-error-tracking.md) | Sentry for errors and tracing | Accepted | 2026-11-29 |
| [010](010-council-sign-in-keycloak.md) | Council Keycloak as the authorisation server; its access tokens next to PATs | Accepted | 2026-12-01 |
| [011](011-frontier-redesign.md) | "Frontier" visual redesign replaces the calm timetable look | Proposed, partly superseded by 012 and 016 | 2026-12-06 |
| [012](012-unslop-and-landing-3d.md) | Drop the "AI product" look; allow 3D on the landing page only | Accepted, partly superseded by 016 | 2026-12-11 |
| [013](013-agent-parity.md) | Agents can do what the signed-in student does, except tokens and account deletion | Accepted | 2026-12-11 |
| [014](014-msc-programme-rules.md) | MSc programme rules as reviewed files; DTU's category colours in the programme ring | Accepted, partly superseded by 016 | 2026-12-14 |
| [015](015-ui-craft-and-motion-library.md) | UI craft guidelines and a lazily loaded motion library | Accepted, partly superseded by 016 | 2026-12-17 |
| [016](016-campus-redesign.md) | Outfit, Inter and DTU red replace the navy look | Accepted | 2026-12-23 |
| [017](017-plans-are-shared-by-link-only.md) | Plans are shared by a link that holds the plan, and in no other way | Proposed | 2026-12-23 |
