# ADR-017: Plans are shared by a link that holds the plan, and in no other way

- **Status:** Proposed
- **Date:** 2026-12-23
- **Related Issue / Requirement:** decisions of 2026-12-23 on the new design (questions 7, 8 and 9); `SHR-01` to `SHR-09`, `ACC-04`, `PLAN-01`, `PRIV-02`, `PRIV-04`, `AGT-03`; amends `01-requirements.md` §3.7 and `03-ux-and-product.md` ("Share dialog", "Shared page"); keeps [ADR-013](013-agent-parity.md)

## Context

The spec has three kinds of sharing: private, unlisted (`/s/{slug}`) and public in a gallery (`/p/{slug}`), with forks, stars, reports and moderation around them (`SHR-02`, `SHR-04` to `SHR-09`). None of these pages exists. What works today is the plan link: `/plan/import#v1…` holds the plan itself after the `#`. `make_plan_link` writes it and stores nothing. `set_sharing` can already mark a plan in an account as unlisted or public and give it a slug, but nothing on the site opens a slug.

For the new design the maintainer decided on 2026-12-23:

- a plan in an account gets no public page and no gallery, only the link;
- passed and failed are in a shared plan only if the owner says so;
- students may share their grades, and the owner switches that on.

## Decision

1. **One way to share.** Every plan, in the browser or in an account, is shared with the same link, `/plan/import#v1…`. It opens a page that shows the plan and changes nothing.
2. **Two switches, both off at first** (`SHR-01`): "Show which courses I passed or failed" and "Show my grades". Grades need the first one. They are two choices of `make_plan_link` (`AGT-05`), so an assistant has them too, and may use them only when the student asked for exactly that.
3. **The link is a copy.** Later changes to the plan are not in it, and it cannot be taken back. Share says both before the student sends it.
4. **A copy starts fresh.** Whoever copies a shared plan gets every course as "planned", without grades, also when the owner showed more. "This is my own plan" keeps both, for moving a plan to another browser.
5. **Not built:** the pages `/s/{slug}` and `/p/{slug}`, the gallery, stars, reporting and moderation of plans (`SHR-04`, `SHR-05b`, `SHR-07`, `SHR-08`, `SHR-09`), and the preview picture of a shared plan (`SHR-02`): the server never sees the plan when the page opens, so it cannot draw one.
6. **`set_sharing` stays, but can only close a plan:** make it private, turn grades off, or replace the slug. It takes no other value, applies at once and points to `make_plan_link` for giving a plan to someone. Before, an agent could file a request to make a plan public; the student said yes and nothing they could see happened. A request of that kind from before this change can be rejected but not approved. No data is removed and no migration is needed.

## Alternatives Considered

- **Unlisted pages with a slug.** A shared plan could follow later changes and be taken back. It needs a page that is never cached, purging, a way to reset links and a decision about what happens to the page when the account is deleted. The link does the main job today.
- **A gallery.** It needs moderation, rules for names and enough plans to look alive. Starter templates and example plans can do that job without publishing a student's own plan.
- **Taking `set_sharing` out.** Clean, but a plan that was opened before could then not be closed again, and `get_shared_plan` still opens such a plan by its slug.

## Consequences

- Nothing about a shared plan is stored, so there is nothing to moderate, to purge or to delete with the account.
- A sent link works for ever and cannot be stopped. The plan in it can be old. Both are said in Share.
- A plan that is too big for a link (4 KB packed) can only be sent as a file.
- Signals from other students' plans (`SHR-06`, `CRS-09`, `PRIV-04`) can no longer come from public or unlisted plans. They would need the choice of the owner (`aggregate_opt_in`).
- `SHR-04`, `SHR-05b`, `SHR-07`, `SHR-08` and `SHR-09` get the note "not planned (ADR-017)" when this record is accepted.

## Revisit Trigger

Students ask for a link that follows their changes or that they can take back, or study advisers want to look at a plan while it changes.
