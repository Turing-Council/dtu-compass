# Card meters without green/red, and motion on the planner

Status: reviewed once (subagent, 2026-12-12). Built: A2 option B (thumbs) and planner motion 1–6, without the ECTS bar recolour. Not built: section A (meter colours); the maintainer kept today's meters. Previews: https://claude.ai/artifact/1qXHv8cZduPQnu9ttQNT8G

## A. Course card meters (`web/components/course-card.tsx`)

Today the workload meter is the only coloured one: `warm` → `bg-warning` (dark `#fc7634` orange, light `#8c4840` brick), which reads as an alarm. Options drawn in the preview:

| | Change | Code |
| --- | --- | --- |
| B Lilac only | workload like the rest | `on` is always `bg-chart-bar`; `warm` keeps only its text-size job (`course-card.tsx:95`) |
| C Indigo for effort | workload in the focus-ring indigo | `warm ? "bg-ring" : "bg-chart-bar"`. Contrast on `chart-track`: 5.2:1 light, 4.2:1 dark |
| D Tonal ramp | steps brighten navy-700 → lilac | 5 new step colours (light + dark), steps pick by index |
| E Dots | 5 dots for 1–5 scales, 2 px bars | new dot markup in `Metric` |
| F Bars for outcomes only | rating `4.7 / 5`, workload chip `2 / 5` | drop meters for the 1–5 scales |

Recommendation: **B**. The label and the word ("Lower") already carry workload; no new rule. C is the runner-up, but indigo already means the focus ring and the "enrolled" status dot (`board.tsx:35`), so it needs a DESIGN.md exception.

Planner ECTS bar (`board.tsx:215`), the only other green/red meter:
- Fill `bg-success`/`bg-warning` → `bg-chart-bar`.
- Over target: its own hatch, `chart-bar` stripes on transparent (keep the shared `HATCH` in `shared.ts:67`: the week-grid clash markers use it, `board.tsx:962,983,1002`).
- Target tick: `bg-background` notch instead of `bg-foreground` (in light theme `foreground` = `chart-bar` = `#030f4f`, so it would vanish).
- Lost signal, accepted: "more than 5 ECTS under target" was orange-only; after this the words ("15 of 30 ECTS") and the Checks issue carry it.
- Out of scope unless asked: status dots (`DOT`), sync icons (`planner.tsx:903,939`), clash/issue markers. DESIGN.md § Colors allows colour for status.
- DESIGN.md § Colors gets one line: "Meters and progress bars are lilac (`chart-bar`). Green and orange are for status only, never for a quantity."

## A2. "More like this" / "Not this" (`web/app/(search)/search/rows.tsx:35`, `Actions`)

Today: two ghost text links after + Plan / + Compare (they wrap to a second line on a 3-column grid). Options on the canvas's "More like this / Not this" board:

| | Shape |
| --- | --- |
| B Thumbs | thumbs up / down icon buttons (44 px) at the end of the action row |
| C Thumbs with words | icon + "Like" / "Not for me" on a quiet second line |
| D Heart and close | heart and × in the card's top-right corner; footer keeps Plan / Compare |
| E A question | "Interested?" + Yes / No chips |
| F Split bar | one full-width bar: "− Less like this" / "+ More like this" |

Rules for any pick: a like is lilac-filled with `aria-pressed` (the code is in `state.like`), never green; no red anywhere. Icon-only buttons (B, D) carry the words as `aria-label` and `title`. They stay plain `<Link>`s so they work without JS. "Not this" folding the card into a one-line "Hidden · Undo" in place (as in the preview) is a behaviour change from today's navigation, which drops the card from the list: decide separately.

## B. Planner motion

DESIGN.md § Motion: transform and opacity only, ≤300 ms, `ease-out` (the theme's `--ease-out`, so the plain Tailwind `ease-out` class is the right curve), exits faster than entries. Entry classes come from **tw-animate-css** (installed, v1.4.0, used by `ui/popover.tsx`). Reduced motion: the global rule (`globals.css:293`) shortens durations but not delays, and does not touch WAAPI; each item below says how it handles that.

| # | Where | Today | Purpose | Motion |
| --- | --- | --- | --- | --- |
| 1 | new `ItemCard` (`board.tsx:463`) | pops in | jarring change | Decide once at mount: `useLayoutEffect(…, [])` in ItemCard asks `ctx.isNew(item.item_id)`, a Board ref of the previous render's ids keyed by `local.id` (Board updates it in its own effect, which runs after the children's). If new: `li.animate({ opacity: [0, 1], transform: ["translateY(8px) scale(0.98)", "none"] }, { duration: 200, easing: "cubic-bezier(0.23,1,0.32,1)" })`; under reduced motion opacity only. A class would be cut off: the check state flips to busy right after every edit (`planner.tsx:279`) and re-renders Board. Only the `k === 0` part of a multi-term card animates. Never on first load or plan switch. |
| 2 | moved card (`claim({item})`, `board.tsx:453`) | jumps terms; focus ring shows only for keyboard | spatial consistency | A real `<span aria-hidden className="pointer-events-none absolute inset-0 rounded-lg ring-2 ring-chart-bar opacity-0">` in the card; in the claim branch `ring.animate({ opacity: [1, 0], transform: ["scale(1)", "scale(1.03)"] }, { duration: 300, easing })`; reduced motion: opacity only. Phone moves go through the Sheet (`board.tsx:668`, `after.current`), not `aim`: hook the pulse there too. |
| 3 | expanded actions (`board.tsx:526`) | snap open | state indication | Content only: `animate-in fade-in-0 slide-in-from-top-1 duration-150`. No height animation; close instant. |
| 4 | Add / Fill panel (`board.tsx:331`) | appears | spatial origin | `key={panel.kind + panel.term}` (so it replays when switching), `animate-in fade-in-0 slide-in-from-top-1 zoom-in-[0.98] origin-top duration-200`. Close instant. |
| 5 | Fill suggestions `<li>` (`board.tsx:350`) | pop in after the fetch | jarring change | `reveal-fast` next to `reveal` in `globals.css` (200 ms, 40 ms apart, `--i` per row), and added to the reduced-motion exemption at `globals.css:347` (delays aren't shortened). Rows clickable from frame one. |
| 6 | ECTS bar main fill (`board.tsx:225`) | width jumps | state indication | Main fill only: `transform: scaleX(…)` `origin-left transition-transform duration-300 ease-out` (it has no rounding; the `overflow-hidden` track clips it). Over-target part, tick: unchanged (`width`/`left`, no transition). Bars also ease on plan switch (Board isn't keyed by plan); accepted. |

Cut after review:
- Setup step tick: finishing the last step removes the card (`planner.tsx:422`), and "import" flips together with #1.
- Setup progress bar `scaleX`: its `rounded-full` ends would distort; changes about once a session.

Rejected: semester fold (frequent, height only, chevron already rotates); week grid, checks, grade charts (data being read); remove exit (needs the edit delayed past focus target, undo and live region); buttons (already `active:scale-[0.97]`); sync note, undo (every edit).

## Files

- `web/components/course-card.tsx`: option B (or C).
- `web/app/(site)/plan/board.tsx`: EctsBar colours, 1–6, ring span.
- `web/app/globals.css`: `reveal-fast` + reduced-motion exemption.
- `DESIGN.md` § Colors: the meter rule.

## Tests (`web/e2e/plan.spec.ts`)

- Adding a course: the new card has a running animation (`getAnimations().length > 0`), the others none.
- Reload, and switching plans: no card animates.
- Moving a card keeps focus on it (exists).
- `just lint test` before the PR.

## PR

`feat(web): calmer meters and planner motion (UX-01, UX-06)`, one PR, no new dependency.
