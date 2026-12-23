# Working notes for our Figma file (temporary)

Delete this folder before the branch is merged. Nothing in it is needed to build the site: that is all in the five files
`../2026-12-23-*`. Start with [`../2026-12-23-code-handoff.md`](../2026-12-23-code-handoff.md).

What is done and what is open stands in [`../2026-12-23-figma-handoff.md`](../2026-12-23-figma-handoff.md).

## What is here

| Path | What it is |
|---|---|
| `figma/GUIDE.md` | How to build and change screens in our file with scripts. Read it before you change anything |
| `figma/lib.js`, `registry.json`, `layout.js`, `da.js` | The builder, the names of all parts with their layer ids, the tool that lines up a page, the tool that makes Danish copies |
| `figma/tokens.mjs`, `css.mjs`, `csscheck/`, `check.mjs`, `cvd.mjs` | The colours and sizes, the script that writes `compass-tokens.css`, and the checks: names, contrast, colour blindness |
| `figma/icons.json`, `icons.mjs` | The icons (lucide names) |
| `figma/export/` | The list of parts and screens out of Figma, and `map.mjs`, which writes `figma-map.md` |
| `figma/state.json` | Ids of the variable collections and their modes |
| `figma/briefs/` | The tasks given to the helpers, and what the last check found (`final-findings.md`, all done) |
| `audit/` | What was there before: the app, the team original, the gap list, the decisions D1 to D25 |
| `colour-src/` | The exact code of the page Colour direction, and course data for examples |

## Rules
- Our file and the team original (view only, never edit it): their addresses are not written here, this repo is public. Ask for
  them.
- Frozen pages, never changed: New direction, Compass variants, Colour direction.
- One page per helper, never two scripts on one page at once. Who reviews did not build.
- A script that fails is rolled back completely. At most 5 pictures per call.
- After a change in Figma: change the note above the screen too, run `layout.js` if a screen was added, export
  `components.json` and `screens.json` again, run `node docs/design/figma-work/figma/export/map.mjs`, and look at the copies
  on the pages Danish and small screens, Dark and Click through. They do not follow by themselves when a screen gets another
  text or layout, only when a part changes.

## Lessons
- Collect instances with `!i.id.startsWith("I")` before a loop.
- A cloned variant loses its property links: set `componentPropertyReferences` again.
- Texts with bold parts need `getRangeAllFontNames`.
- A child moved from a row to a column keeps `layoutGrow = 1`.
- The focus ring shows only with a fill and `clipsContent`.
- Menu has 30 variants, the most Figma allows. Variant values hold no commas.
- When a button changes its kind with `setProps`, its icon can stay invisible, even after `keepIcons`. Copy a button that is
  right.
- A copied layer can only be searched in the next script.
