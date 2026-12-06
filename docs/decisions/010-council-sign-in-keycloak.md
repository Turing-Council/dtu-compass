# ADR-010: Council Keycloak as the authorisation server; its access tokens next to PATs

- **Status:** Accepted
- **Date:** 2026-12-01
- **Related Issue / Requirement:** `#87`, `#79`, `AGT-07`, `SEC-05`, `ACC-02`, `02-architecture.md` §1, §7

## Context

#79 chose Keycloak, and #87 (maintainer, 29/11/2026) made it **one shared instance for all
Turing Council apps** (Compass, Study, Careers) instead of a Compass-only broker. Compass gets its
own clients and scopes there. Until now `/mcp` accepted personal access tokens (PATs) only, and
its protected-resource metadata named no authorisation server.

Constraints:

- The council runs Keycloak as **one replica on one VM** (`id.turingcouncil.com`), so it can be
  down; PATs and `/mcp/public` must not depend on it.
- MCP clients (Claude, ChatGPT) refresh tokens on their own for months. A Compass account deleted
  under GDPR (#88) must not come back because an agent refreshed its token.
- AGT-07: tokens are bound to the canonical `/mcp` URL (RFC 8707); web tokens must not work at
  `/mcp` and the reverse.

## Decision

- **Authorisation server:** the shared council Keycloak, realm **`turing-council`**, issuer
  `https://id.turingcouncil.com/realms/turing-council` (test realm `turing-council-test`). Realm
  and client configuration live in `Turing-Council/identity`, not in this repo.
- **Configuration switch:** `OIDC_ISSUER` on the api. Set, `/.well-known/oauth-protected-resource`
  lists it in `authorization_servers` and advertises `compass.plans.read` /
  `compass.plans.write` in `scopes_supported` and in the `WWW-Authenticate` `scope`. **Unset is
  exactly the PAT-only behaviour: it is the rollback.**
- **Tokens next to PATs** in `backend/dtuca/auth.py`: a bearer starting `dtuca_pat_` is a PAT;
  anything else is a council access token. It is verified locally (no introspection):
  JWKS from the issuer's discovery `jwks_uri`, cached, refetched on an unknown `kid` at most once
  per 30 s and at least hourly, by one thread at a time within a 5 s overall deadline while
  other requests use the cached keys (a slow issuer never stalls PATs); RS256/ES256 only; `iss` exact; `exp`/`nbf` with 60 s leeway;
  `typ == "Bearer"` (Keycloak's ID and refresh tokens are refused). An unreachable issuer is a
  503 with `Retry-After`, never an accept. `pyjwt[crypto]` does the JOSE work (already in the lock via `mcp`, now a
  direct dependency).
- **Audience split:** `aud` must be `{PUBLIC_API_URL}/mcp` at `/mcp` (Keycloak's resource
  indicators on the `dtu-compass-mcp` client) and `dtu-compass-api` for the web app's REST calls
  (audience mapper on `dtu-compass-web`). The api does not rely on Keycloak's mappers alone: a
  token whose `aud` contains `dtu-compass-api` is refused at `/mcp` even when its `aud` list also
  names `/mcp`, and the web side additionally requires `azp` `dtu-compass-web`. The verifier
  takes the audience as a parameter; REST wiring comes with the web sign-in (BFF, plan issue 7).
- **Scopes:** OAuth `compass.plans.read` / `compass.plans.write` map to the internal `plans:read` /
  `plans:write`; PATs keep `plans:*`. The tools see only the internal names.
- **Unknown-`sub` rule:** the principal is the `app_user` whose `idp_subject` equals the token's
  `sub` and that is not deleted. Anything else is a 401 telling the student to sign in on the web
  first (also in the challenge's `error_description`, so clients show it instead of looping
  through OAuth). Only the web sign-in callback creates users, so an agent's refresh chain can never
  create or recreate an account.
- **Audit:** calls run as `CallerKind.MCP_OAUTH`; `plan_version.client_id` is `oauth:<azp>`
  (`pat:<token id>` for PATs).

## Alternatives Considered

- **A Compass-only Keycloak (2 replicas, as `02-architecture` §1 assumed):** more availability,
  but another instance to run and patch for one app; rejected in #87.
- **Token introspection instead of local JWT checks:** revocation is immediate, but every `/mcp`
  call would depend on Keycloak being up and add a round trip. With access tokens of at most
  5 minutes, local checks are enough.
- **Create `app_user` on first sight of a new `sub` at `/mcp`:** simpler onboarding from an
  agent, but a deleted account would come back on the agent's next refresh (GDPR, #88).
- **Advertise `plans:*` to OAuth clients too:** clients would ask Keycloak for scopes it does not
  have; the council realm namespaces scopes per app.

## Consequences

- Keycloak being down stops new OAuth calls (503) but not PATs, `/mcp/public` or the public site.
- A student must sign in on the web once before an agent can connect with OAuth.
- Rotating a realm key is picked up within 30 s of the first token signed with it; a removed key
  stops working within the hour (sooner on a restart).
- The api now makes outbound HTTPS calls to the issuer (discovery and JWKS only).

## Amendment (02/12/2026): a deleted account does not block the council login

Maintainer decision for #88 (ACC-04): deleting the DTU Compass account must not lock that council
login out of Compass for good. A later **deliberate web sign-in** creates a fresh, empty account;
`/mcp` and refresh chains still never create or bring back an account (the unknown-`sub` rule
above is unchanged).

- **Mechanism: the `app_user` row is deleted**, not marked. Shared plans the student keeps are
  anonymised first (`owner_id` NULL, grades removed from the items and the version history, open
  approvals dropped); everything else that references the user cascades (plans, web sessions,
  personal tokens, stars, reports) or keeps its row with the reference set to NULL
  (`plan_version.actor_user_id`, `llm_usage_daily.user_id`). No row keeps the council `sub`, so
  the next web sign-in simply finds no user and creates one; the callback's 403 `account_deleted`
  is gone. `app_user.deleted_at` is no longer read or written; it stays in the schema until a
  contract migration, because an api replica still running the previous code reads it during a
  deploy.
- **Why not a tombstone** (`deleted_at` set, `idp_subject` cleared) **or a partial unique index**
  (`WHERE deleted_at IS NULL`): the index variant keeps the `sub` forever, which is retention of an
  identifier after an erasure request (GDPR Art. 17). A tombstone without the `sub` would hold
  only an id and two timestamps, and nothing joins to it once the references are NULL. SEC-05's
  audit trail ("every write records who made it") lives in `plan_version`: actor kind, client
  (`pat:<token id>` or `oauth:<azp>`) and time survive for the plans that stay online, without a
  person behind them.
- **Recent sign-in.** Deletion needs a sign-in from the last 10 minutes: the callback stores the ID
  token's `auth_time` on the session (`web_session.auth_time`), and
  `/api/auth/login?reauth=1` sends `prompt=login` and `max_age=0`.
- **Keycloak sessions.** After the deletion commits, every Keycloak session Compass holds a
  refresh token for is ended, as sign-out does (best effort), so on a shared computer the next
  "Sign in" asks for the credentials instead of silently creating a fresh account.
- **Consents and refresh chains.** Compass has no admin rights in the council realm, so it cannot
  revoke the consents a student gave to agents, nor their refresh tokens. After deletion those
  agents get 401 `account_not_found`; if the student later signs in on the web again, an old agent
  whose refresh chain is still alive reaches the new, empty account. The account section of the
  privacy page therefore links to Keycloak's account console (`{OIDC_ISSUER}/account/`), where
  the student disconnects agents ("Applications") and can delete the council account itself.
  Revisit if Compass gets a realm-management service account.

## Revisit Trigger

- Council Keycloak moves to more than one replica or a different host (update `OIDC_ISSUER`).
- Clients need step-up (`insufficient_scope` 403) instead of tool-result scope errors.
- Access tokens become long-lived (over 5 minutes): then consider introspection or a deny list.
