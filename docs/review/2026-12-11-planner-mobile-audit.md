# Planner mobile audit (WP-H step 0, issue I-5)

Date: 2026-12-11. Code: `main` (planner `web/app/(site)/plan/`). No code was changed.

## Method and limits

- `next dev` against `web/e2e/mock-api.ts` (full mock, then `MOCK_NO_TEMPLATES=1` for the no-template case).
- Playwright Chromium, 375×812 and 320×640, `hasTouch` + `isMobile`, DPR 2. The full set (66 screenshots,
  15 MB: `main-*` = empty/blank/import/add flow, `flow-*` = template plan, card, status/grade, move, undo,
  4-term plan, `notemplates-*`; the first number is the width) is not committed. Six key ones, resized to
  375 px wide, are in [`docs/design/img/planner-audit/`](../design/img/planner-audit/) (see "Key screenshots"
  below); the other file names below refer to the full set.
  The round black "N" badge in the corner is the Next dev overlay, not the product.
- Tap-target and font sizes below are measured from computed styles (`getBoundingClientRect`,
  `getComputedStyle`), not guessed.
- **Not verified** (emulation cannot show them, per the `mobile-native` skill): the iOS input zoom itself,
  the on-screen keyboard covering inputs, sticky hover, real scroll feel. Needs a real phone.
- My script's "add a second and third course to a blank plan" step timed out (script selector, not a
  product finding), so the busy-term views come from the template plan instead.
- Positive: no horizontal overflow at 375 or 320 in any state (`overflow: 0` everywhere). The per-day week
  list works. Move/status/grade/undo all function.

## Key screenshots

| | |
| --- | --- |
| ![#1 plan starts far down](../design/img/planner-audit/flow-375-01-plan-top.png) | ![#6 checks above the board](../design/img/planner-audit/flow-375-03-checks.png) |
| #1: the first screen of a template plan | #6: checks pushed above the board |
| ![#5 card actions inline](../design/img/planner-audit/flow-375-04-card-open.png) | ![#9 after Move](../design/img/planner-audit/flow-375-06-moved.png) |
| #3, #5: card actions expand inline, 36 px controls | #9: after Move |
| ![#2 Undo out of reach](../design/img/planner-audit/flow-375-07-undo.png) | ![#7 empty state without templates](../design/img/planner-audit/notemplates-375-01-empty.png) |
| #2: Undo is ~1,500 px up | #7: the empty state with no approved template (production) |

## Ranked failures

### 1. High: the plan starts 1.5 screens down

On a template plan the first term heading sits about 1,250 CSS px down: a header card (ECTS dial 0/target,
title, two status pills, Undo/Redo/History, "Plan options", storage warning), then the Checks list, then
the board. Checks are deliberately ordered first on phones. Blank plans are the same minus the checks
(`main-375-07-blank.png`, `flow-375-02-plan-full.png`, `flow-375-03-checks.png`).
Cause: `planner.tsx:701` (header card, `p-5`, dial + title + pills + toolbar stacked), `board.tsx:788`
(`order-first` on the checks `<aside>`), `board.tsx:836` (a term's checks only collapse when it has more than 4).

### 2. High: Undo is out of reach, and nothing stays on screen

After "Move" or a status change the viewport is in the middle of a 3,700 px page and Undo lives in the
header card at the top, so undoing means scrolling back ~1,500 px (`flow-375-06-moved.png`,
`flow-375-07-undo.png`). There is no sticky element at all: the ECTS dial scrolls away, and only a per-term
ECTS bar remains (`board.tsx:124`). Cause: the toolbar is part of the `planner.tsx:701` card, not fixed.

### 3. High: controls below 44 px

Measured 36 px tall: Undo/Redo/History/Plan options, Move, Remove, Keep it, "Apply fix", card header,
"+ Add a semester". Measured 32 px: "Add course", "Fill this term", "Week" (`h-8`). Selects 36 px.
Site chrome links (Search/Discover/Planner/Compare) are 32 px, the language link 26 px.
Cause: `BTN` is `h-9` (`shared.ts:57`), `SELECT` is `h-9` (`shared.ts:62`), and board overrides to `h-8`
(`board.tsx:171, 263, 267`; `h-9` at 213, 384, 570). `LINK_BTN` is `min-h-9` (`planner.tsx:851`).
Screenshot: `flow-375-04-card-open.png`.

### 4. High: inputs and selects are 13 px, so iOS Safari will zoom on focus (not verified on a device)

Computed font-size 13 px on every Move/Status/Grade select, the "Add course" search input, the Start-form
term selects and the import textarea. `text-caption` is `0.8125rem` (`globals.css:228`).
Cause: `SELECT` (`shared.ts:62`), search input `board.tsx:568`, import textarea in `Start`
(`planner.tsx:893` onward). `FIELD` (`shared.ts:61`) uses `text-body` and is fine. Fix per skill: 16 px, not `maximum-scale`.

### 5. High: card actions expand inline and are cramped

Tapping a card inserts Move to… (select + separate "Move" button), Status, Grade, Keep it, Remove into the
card, pushing everything below it down (`main-375-12-card-expanded.png`,
`flow-375-04-card-open.png`). At 320 px the Move-to select truncates the target ("Autumn 202…",
`flow-320-05-status-grade.png`), and move is a two-step choose-then-confirm with a 36 px button. The `+`/`−`
glyph is the only open/close cue. Cause: `board.tsx:321-395` (`open` state inline, `flex-wrap` row at 366-384).
Matches the already-planned bottom sheet.

### 6. Medium: checks are full-width cards that repeat context

Three issues take ~450 px and sit above the terms: a prerequisite problem, an ECTS warning per term
(`flow-375-03-checks.png`). The "Show 00105" link and "Apply fix" button are separate 36 px targets. There is
no count-only summary. Cause: `board.tsx:788-841`.

### 7. Medium: the empty state gives no idea what a plan looks like

With templates: a text card plus Start blank and Import (`main-375-02-empty-full.png`, 2,115 px tall, form
fields first). With no approved template, which is production today: just Start blank and Import, two plain forms
(`notemplates-375-02-empty-full.png`). Cause: `planner.tsx:965` (`showCard` hides the card when the list is empty).
Also: the template card shows the API-unreachable message when the API is down (seen once before the mock was up).
Start blank asks for a name and first term before anything happens (`planner.tsx:893`).

### 8. Medium: a 4-term plan is ~5,000 px of scroll and has no way to jump

Template plan with Autumn, January, Spring, June: 5,064 px at 375, 5,360 px at 320
(`flow-375-08-full-plan-full.png`, `flow-320-08-full-plan-full.png`). Empty terms ("No courses yet", January,
June) take a full block each; there is no term index, no collapse, no way to see all terms at a glance.
Cause: `board.tsx:150-270` (each term always fully rendered), cards ~120 px each.

### 9. Low: moving a course lands you in a different part of a long page

After Move the viewport shows the moved card in its new term (focus follows, good for a11y) but the old term
and your place are gone (`flow-375-06-moved.png`). Combined with #2 there is no "moved, undo" prompt on screen.
Cause: focus management in `board.tsx:301-303`; no toast.

### 10. Low: week view on a phone

Works (per-day list, no table) but only per term and again 100+ px per row
(`main-375-20-week-view.png`). Not broken.

## Decision D6: phone layout

**Decided (maintainer, 2026-12-11):** a vertical timeline of all terms; a semester folds to a one-line summary
(ECTS and issue count), past semesters start folded, and "Jump to" moves between them. No one-term switcher.
Implemented in WP-H (`feat/planner-mobile`).

**Recommendation: vertical timeline of all terms, with collapsed terms, not a one-term-at-a-time switcher.**

Reasons from what I saw:
- The plan already is a vertical timeline and that part is not what hurts. What hurts is what sits above and
  inside it (#1, #2, #3, #5). Those fixes are needed under either layout.
- The data crosses terms. 00120 "Programming Project" appears in both Autumn and Spring ("continues from…"),
  the prerequisite check and its fix ("move 00700 to Spring 2028") span terms, and ECTS clashes are per term.
  A switcher hides exactly the state the checks refer to; collapsed terms keep a one-line per-term summary
  (ECTS, issue count) always visible.
- Height is the cost (#8), and collapsing is the direct answer: a collapsed term is ~60 px instead of 500+ px,
  so 4 terms fit on about one screen, and the open term is the one being edited.
- Move to… needs a target term; with a timeline the target list is the visible term list, with a switcher
  it is a hidden state.

Suggested supporting changes: sticky compact bar (total ECTS + issue count + Undo), checks as a count that opens
a sheet, card actions in a bottom sheet, 44 px targets, 16 px inputs, a preview plan in the empty state.
