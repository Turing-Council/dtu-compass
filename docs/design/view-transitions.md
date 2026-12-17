# View transitions

How DTU Compass uses the View Transitions API (guidelines §1.1, tip T2; ADR-015). This records a spike run on
2026-12-17 with React 19.3.1, Next 16.4.6 and Chromium (Playwright's build), against the standalone server and the mock
API. The demos are on `/styleguide` (Motion section) and `/styleguide/transition`.

## What we use

| Case | Mechanism | Helper |
| --- | --- | --- |
| Card or row → course page (soft navigation) | React `<ViewTransition>`, type `to-course` | `<CourseTransition code part="code" \| "title">` on both sides, `<Link transitionTypes={[TO_COURSE]}>` on the card |
| An explicit in-page move (planner Move) | React `<ViewTransition>`, type `move` | `<MoveTransition id>` around each card, `startMove(() => setState(…))` |
| Header nav underline across hard navigations | Cross-document `@view-transition` (CSS only) | class `vt-nav-current` on the active link's underline |

All helpers are in `web/components/motion/view-transition.tsx` (server-safe) and `move.ts` (client). The CSS is in
`web/app/motion.css`.

## Findings

- **Card → course morph works on a dynamic route.** `/styleguide/transition` is rendered per request (like
  `/course/[code]`) and has no `loading.tsx`; the soft navigation commits the new page in one go, so React pairs the
  names and the code chip and title morph (300 ms, `--ease-out`). Keep it that way: a `loading.tsx` (or a Suspense
  fallback around the hero) would commit a fallback first and no pair would form. (Plan review item 1 also forbids a
  course `loading.tsx` for CDN reasons.)
- **`move` works**: the moved card's old and new boundaries pair (share), and siblings that shift get `update`, so the
  whole column reflows smoothly.
- **Every boundary is `default="none"`.** Each animates only for its own type. Untyped transitions (Explore's filter
  `startTransition` router pushes, `router.refresh()`, Suspense reveals, browser back) don't animate them. React still
  starts a document view transition for those when a boundary is affected, but it cancels the unnamed ones (zero-length
  group animations), so nothing visible happens.
- **React only names boundaries that are in the viewport** when the transition starts. Off-screen ones just swap. Fine
  for us; don't be surprised in tests (scroll the element into view first).
- **Names must be unique on the page at the moment a transition starts.** Two elements with the same
  `view-transition-name` make the browser skip the whole transition (per the spec, `InvalidStateError`; not exercised in the spike; the
  navigation itself still happens). The same course can appear in several Explore rows (Rated row, personal rows, results), so **only the main
  results list wraps its cards in `<CourseTransition>`**. Course codes are unique within that list. On the planner,
  use the plan item id, not the course code (a course can sit in two terms).
- **Reduced motion**: `::view-transition-*` pseudo-elements are not matched by the global `*` reduced-motion rule, so
  `motion.css` resets them explicitly (`animation: none`). Checked: with `prefers-reduced-motion: reduce` the page,
  the move and the hard navigation all swap with no animation.
- **Cross-document transitions (header)**: `@view-transition { navigation: auto; types: page }` with
  `:root { view-transition-name: none }`. Only `.vt-nav-current` animates; the rest of the page is never captured, so
  it swaps as before. The name is applied only while a transition of type `page` is active
  (`:root:active-view-transition-type(page) .vt-nav-current`). Without that guard the underline was also captured by
  every React same-document transition (it showed up as a `nav-current` group during `move` and `to-course`), which
  costs a snapshot and blocks clicks on it for the duration. With the guard, React's transitions and the cross-document
  one don't touch each other. React sets `view-transition-name: none` on the root itself when the root is unaffected,
  so the global `:root { view-transition-name: none }` changes nothing for React. The spike proved it with a demo bar
  on the styleguide; that bar was removed so the header's active link stays the only `vt-nav-current` on any page.
- **No console errors, no hydration warnings** in the spike (React adds `view-transition-name` styles only during a
  transition, never in server HTML).
- `::view-transition { pointer-events: none }` lets clicks during a transition reach the live page.

## Browser support

- Same-document (`document.startViewTransition`, which React uses) with types and `view-transition-class`:
  Chromium 125+, Safari 18.2+; Firefox has same-document transitions since 144 (types not verified). Elsewhere React just updates the DOM.
- Cross-document (`@view-transition`): Chromium 126+, Safari 18.2+. Firefox ignores it.
- `:active-view-transition-type()`: Chromium 125+, Safari 18.2+.
- Only Chromium was run here (as in CI). Safari is progressive enhancement and unverified.

## Rules for area work packages

1. Wrap the parts, not the card: the code chip and the title (`part="code"`, `part="title"`), `w-fit` on the element so
   the snapshot scales instead of stretching. Same `code` and `part` on the course page hero.
2. Add `transitionTypes={[TO_COURSE]}` only on links from a course card or row to its course page.
3. One named list per page (Explore: the main results). Never name a course twice.
4. Planner Move: `startMove(() => edit(…))` with a plain state update inside (no `await`), `<MoveTransition id={item.id}>`
   around each card. If drag (WP7) also moves cards, reset the drag transform inside the same update so the card does
   not animate back.
5. Header (WP3): put `vt-nav-current` on the active link's underline element only (one per page), keep the links plain
   `<a>` (hard navigations). Nothing else needs a name, and nothing else may use the class: two on one page make
   Chrome log an error and skip the transition.
6. Don't call `document.startViewTransition` yourself: React runs one transition at a time and starts its own for any
   transition that touches a `<ViewTransition>`.
