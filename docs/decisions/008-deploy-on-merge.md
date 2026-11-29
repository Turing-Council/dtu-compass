# ADR-008: Deploy to production on every merge to `main`

- **Status:** Accepted (the maintainer decided)
- **Date:** 2026-11-29
- **Related Issue / Requirement:** `OPS-04`, `OPS-05`, 02-architecture §9.1, `#73`

## Context

Production is one Dokploy compose app (`infra/dokploy/docker-compose.yml`) that pulls images from
GHCR. `.github/workflows/images.yml` builds `dtu-compass-{api,web}:<sha>` on every push to `main`
and moves `:main` only after both images of that commit exist, so `:main` never names a
mismatched pair.

Until now a deploy was manual: set `IMAGE_TAG` in Dokploy to the new commit SHA and call
`compose-deploy`. That was the default from #73 but never got an ADR. It made every merge a
second, hand-run step that was easy to forget, so production lagged `main`.

`main` is protected: a change lands only through a PR with a review, green CI and an up-to-date
branch. A merge is therefore already the release decision.

## Decision

- The compose file uses `${IMAGE_TAG:-main}` for both images. With `IMAGE_TAG` unset, a deploy
  pulls `:main` (`pull_policy: always`) and compose recreates the containers whose image changed.
- `images.yml` gets a `deploy` job that runs only on a push to `main`, after the build job (both
  images pushed and `:main` moved). It POSTs `https://dokploy.turingcouncil.com/api/compose.deploy`
  with `{composeId}` and the `x-api-key` header, plus Cloudflare Access service-token headers
  because Access protects the Dokploy host. A non-2xx answer fails the job.
- Secrets: `DOKPLOY_API_KEY`, `DOKPLOY_COMPOSE_ID`, `CF_ACCESS_CLIENT_ID`,
  `CF_ACCESS_CLIENT_SECRET`. Without the first two the job skips with a notice, so forks and an
  unconfigured repo stay green. The job has `permissions: {}`, its own `concurrency` group
  (`deploy-production`, no cancel) so deploys never overlap, and never runs on
  `pull_request_target`.
- `IMAGE_TAG` stays as an override: set it to a SHA to roll back or pin.

## Alternatives Considered

- **Pinned SHA per deploy (the earlier default).** Pros: what runs is named exactly in Dokploy;
  nothing changes production without a human. Cons: a manual step on every merge, production
  drifts behind `main`, and the review on `main` already is the human gate. The pin survives as
  the rollback mechanism.
- **Dokploy's git webhook / autodeploy on push.** Pros: no secret in GitHub. Cons: it fires on
  the push, while the images take minutes to build, so it deploys the previous `:main` (or an
  image that doesn't exist yet when pinned): it races the build. Calling Dokploy from the workflow
  after the `:main` move removes the race.
- **Deploy `:<sha>` from the workflow (set `IMAGE_TAG` via the API, then deploy).** Pros: Dokploy
  always shows the exact SHA. Cons: CI would need write access to the app's environment, which
  holds the production secrets; rewriting the whole env from CI risks losing them. Rejected for a
  key that only needs to deploy.

## Consequences

- A merge reaches production within minutes, with no manual step. The job only queues the deploy;
  its outcome is in Dokploy's Deployments tab.
- Production follows `:main`, so Dokploy's env no longer shows which SHA runs; the Images run and
  GHCR do. `/readyz` reports the data release, not the code.
- A deploy whose new image recreates `compass-pipeline` **kills a running pipeline job** (refresh,
  first release). The raw store and the database are safe and the run lock (a Postgres session
  lock) is released, so the job can be started again. Hold merges during a long refresh.
- `compass-db` (`postgres:18`, no `pull_policy`) is not recreated by a normal deploy; ADR-007
  (PR #104, open) records the same and the actions that do touch it.
- **Rollback:** set `IMAGE_TAG=<old sha>` in Dokploy and deploy. Later merges keep redeploying
  the pinned SHA until `IMAGE_TAG` is removed (or set to `main`) and the app is deployed again. The
  compose file itself is always read from `main`, so a bad compose change is reverted by PR.
- A schema change must stay expand/contract (`OPS-05`): `compass-migrate` runs on every deploy,
  now every merge.
- Operationally required once: the four GitHub secrets (a Dokploy API key and a Cloudflare Access
  service token, both with an expiry and kept in the vault) and removing the old pinned
  `IMAGE_TAG` from the Dokploy env (`infra/dokploy/README.md`, "Deploy on merge").

## Revisit Trigger

A staging environment exists (deploy `main` there and promote to production), production needs
a release approval beyond the PR review, or a bad merge reaches production that a manual gate
would have caught.
