# ADR-005: Starter templates are `plan` rows

- **Status:** Proposed
- **Date:** 2026-11-29
- **Related Issue / Requirement:** `#64`, `SHR-05a`, `SHR-03`, `02-architecture.md` §3.2

## Context

SHR-05a needs read-only, admin-reviewed first-year plans per BSc programme. §3.2 already has `plan` (with `template_kind[null|starter|curated]`) and `plan_item` (with `suggested`) for user plans, curated plans and forks. The user tables (`app_user` and the rest) do not exist yet; M3 adds them.

## Decision

Templates are `plan` rows with `template_kind = 'starter'`, `owner_id` NULL and `visibility = 'public'`, with their courses in `plan_item`. Migration 0004 creates `plan` and `plan_item` in their §3.2 shape, with two additions for templates: `plan.reviewed boolean default false` (nothing unreviewed is ever listed or served) and `plan.source_release_id` (the release the draft was generated from, `ON DELETE SET NULL`). `plan.owner_id` is a plain nullable uuid until `app_user` exists; M3 adds the foreign key (an additive `ALTER`). `plan.id` is the stable template id.

`feedback` (same migration) follows §3.2 as written. A data issue stores its `kind` (`schedule|prereqs|grades|other`) in `context`, because §3.2 has no kind column; `category` is `data_issue`.

## Alternatives Considered

- **A `template` / `template_item` pair:** smaller today, but M3 would then duplicate the columns for curated plans and forks (copying a template into a user's plan is a row copy within one table).
- **A `reviewed` flag in `tags` or `visibility`:** hides a safety property in a free-form field. A boolean is checked in one place (`dtuca.tools.templates._visible`).
- **Templates in the snapshot:** a review would then need a release switch, and a take-down would wait for the next poll.

## Consequences

Starter, curated and community plans share one table and one set of tools. `list_templates` and `get_shared_plan` read the database, so they are `POST` tools (never CDN-cached: a take-down must show at once). Regenerating a draft replaces an unreviewed one in place (same id) and never touches a reviewed one.

## Revisit Trigger

M3 (accounts and plan sync) needs a column or constraint this shape cannot express, or template reads become hot enough to need caching.
