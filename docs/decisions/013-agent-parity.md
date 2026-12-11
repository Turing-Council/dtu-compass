# ADR-013: Agents can do what the signed-in student does, except tokens and account deletion

- **Status:** Accepted
- **Date:** 2026-12-11
- **Related Issue / Requirement:** feedback round 2026-12-11 I-3 / WP-A2, decision D2; `AGT-05`, `AGT-07`, `AGT-08`, `AGT-13`, `ACC-03`, `ACC-04`, `SEC-06`; amends `02-architecture.md` §5.1, §5.3, §6, §7 and reverses the 2026-11-21 review's "owner approval in the web app" blocker fix

## Context

Through `/mcp` and the built-in assistant an agent could do less than the student in the web app: no display name, no data export, no view of pending approvals, and no way to apply a share or a delete. Those were `auth="web"` tools or plain web routes, kept away from agents because approving was "the human check itself" (§5.3) and the export "exposes all of a user's data". In practice the student talks to the agent, and having to switch to the web app for every share or delete is the friction behind I-3.

The maintainer decided (D2, 2026-12-11): through MCP and the assistant, the AI can do everything a signed-in user can, **except create personal access tokens and delete the account**.

## Decision

1. **Opened to OAuth, PAT and assistant callers**, as ordinary `auth="user"` registry tools (AGT-05: same definition for REST, MCP and the assistant), with the existing scopes:
   - `update_display_name`: `plans:write` (a profile write, like `update_me`).
   - `list_approvals`: `plans:read`. `decide_approval`: `plans:write`.
   - `export_my_data` (new tool): `plans:read`. It returns the web download's data (`GET /api/account/export`, now a thin wrapper over the same function) under one `data_untrusted` field (SEC-06), without personal-token and web-session metadata (credentials stay web-only) and without each version's item snapshots (bounded output; `get_plan(diff_against_version)` or the web download has them).
   No new OAuth scope: the export is mostly plans and their history, and an extra `compass.account.*` scope would need a Keycloak change for every client while protecting little that `plans:read` does not already reveal. The identity repo needs no change.
2. **Still web-only:** `create_personal_token`, `list_personal_tokens`, `revoke_personal_token` (`auth="web"`: a token must never mint, see or revoke tokens) and account deletion (a plain `/api/account/delete` route, never a tool).
3. **Approvals stay, and the agent may approve.** `set_sharing` (widening), `delete_plan` and the assistant's `set_meta` on a shared plan still file a `pending_approval` and return its `approval_id`. The agent then asks the student and, on a clear yes, calls `decide_approval`; the student can still approve at the `approve_url` instead. `decide_approval` is annotated `destructiveHint: true`, so MCP clients that confirm destructive calls show the student a prompt.
4. **Recent sign-in only for browser callers.** Approving from the web app, or from the assistant inside it, still needs a council sign-in within 10 minutes (the session's `auth_time` is now passed to the assistant): a browser left signed in cannot publish or delete. A token caller has no session to go stale; the token is the grant the student gave that agent.
5. **Audit.** Every action keeps its caller: the request row names the requesting client, the applied `plan_version` names the approving one (`actor_kind` `mcp`/`assistant`, `client_id` `oauth:<client>` or `pat:<id>`, message `approved <id>: ...`), and every decision is logged with its caller, which also covers deletes (they leave no plan row). The api now sends its own `dtuca` INFO logs to stderr (they were dropped before).

## Alternatives Considered

- **Let agent callers act directly** (no request for agents): one call instead of three, but the approval system would have no producer left except the web, `list_approvals`/`decide_approval` would be dead for agents, and the explicit "ask, then approve" step and its audit row would go. Rejected as the bigger change with a weaker trail.
- **Keep approvals web-only** (the old §5.3): contradicts D2.
- **A new `compass.account.read`/`.write` scope** for the export and display name: finer consent, but every client must be reconfigured in Keycloak and re-consented, for data that `plans:read` already mostly covers. Rejected; revisit below.

## Consequences

- **The owner approval no longer guards agent callers.** An agent can approve its own share or delete request. For agents the approval is an explicit, audited confirm step that relies on the agent asking the student (tool descriptions, server instructions, the assistant's system prompt say so) and on the client's own confirmation of destructive calls. It still guards the web app's session (recent sign-in) and leaves a 24-hour, visible request when the agent hands the link over instead.
- **SEC-06 weakens accordingly.** A prompt-injected agent that obeys the injected text can now publish or delete the student's own plans (never another user's: authorisation is unchanged). The `*_untrusted` fields, the confirm step and plan history (undo for sharing changes) remain; a deleted plan cannot be restored.
- **The export reaches agents**, minus token and session metadata; the complete export stays a web download.
- §5.3 web-only list, §6, §7, AGT-08 and the review log's blocker note are updated to match.

## Revisit Trigger

An abuse report or incident where an agent published or deleted a plan the student did not want; MCP clients widely supporting elicitation (then the server can ask the student directly instead of trusting the agent); or students asking to grant an agent plans but not their account data (then add the account scope).
