# Your job: from Figma to the repo. Notes for the developer, the token file and the map
You work only in the repo, never in Figma. Read `AGENTS.md`, then `docs/design/figma-work/README.md` (the part "Facts for the code handoff notes" and "Decisions a person has to take"), `docs/design/2026-12-23-figma-handoff.md`, `docs/design/figma-work/audit/fix-list.md` (decisions D1 to D25) and `docs/design/figma-work/audit/code-inventory.md`.
You may write only these files: `docs/design/2026-12-23-code-handoff.md` (new), `docs/design/2026-12-23-compass-tokens.css`, `docs/design/2026-12-23-figma-map.md`, `docs/design/figma-work/figma/css.mjs`, `docs/design/figma-work/figma/export/map.mjs`. No app code, no git commands that change anything. The repo is public: no internal plans, no private links, no names or personal details.

## 1. The token file
In `figma/css.mjs`: add the four `--cat-*-tint` names that today's code uses to the block "Old names" (look up in `web/app/globals.css` which ones and what they stand for, point them at the nearest new token) and add `--radius-full: 9999px`. Write the file again (the head of css.mjs says how). Then run `figma/csscheck/check-css.mjs` and `trial.mjs` from the repo root (they need the packages of `web/`: install them from the lock file if they are not there, do not change the lock file). Last result: 0 missing, 510 pairs, 0 too low, 0 classes lost. Give me the new result as it is.

## 2. The map
`figma/export/map.mjs` writes `docs/design/2026-12-23-figma-map.md` from `components.json` and `screens.json` in the same folder. The column Address is wrong in places. Rule: take an address only when it stands right after the launch tag at the start of the note (for example `**Launch** · /search?q=…`); an address later in the text is where something leads to. No address there means: write "opens on top of a page" in the column. "Compare, only what differs" is `/compare?c=…&differs=1`. Fix it, run it, and check 20 rows by hand against the notes in `screens.json`. The exports will be made again at the end, so the script must work by itself: say at the top how to run it.

## 3. The notes: `docs/design/2026-12-23-code-handoff.md`
For the developer (a person or an AI agent) who writes the new frontend. They have the Figma file, the map and the token file. Your notes say what those do not. **Check every statement in the code before you write it, with file and line**, also the ones in the README: numbers may have changed. Leave out what you cannot confirm, and tell me.
Parts, in this order, each as short as it can be:
1. Start here: the four sources (Figma page list, map, token file, this file) and how they fit together. How to read a Figma part: variants are props, a text property is a string prop, "Show …" is a boolean or simply a missing value, a slot is `children`, the description names the file.
2. What stays: all logic in `web/lib/`, the server actions, the API client. What each file gives to the new view.
3. What changes, file by file: globals.css, layout.tsx, motion.css, utils.ts, tests/tokens.test.mjs, manifest, icons, share images, and which old files go away at the end.
4. Old names to new names: a table with how often each is used today.
5. How to write the parts, so that nothing is written twice: `components/ui/` for plain controls, `components/` for course things, `components/<area>/` for one area; one file per Figma part; props named like in Figma; no texts inside parts (they come from `web/lib/i18n.ts`, both languages); server components unless there is a press; numbers and words like Low, High, Heavy from one function each; loading, empty and error are states of the same part. Look at how `web/components` does it now and stay close to it.
6. Browser storage and new addresses.
7. Backend work the design needs, each with its requirement ID from `docs/rebuild/01-requirements.md` when there is one, and what the page does until it is there.
8. Left out on purpose or later: a table (what it is today, dropped or after launch).
9. Touch, keyboard, screen reader: the rules that every part must keep.
10. Order of work: small pull requests, each one can go live alone, with the parts and screens it needs.
11. Decisions a person has to take, as questions.
Also open `docs/decisions/` and `DESIGN.md` if it exists: list where the new design disagrees with them, because that needs a decision record.
Plain, short words. Tables only for lists of names. No praise.

## Your answer
What you changed, the results of the two checks word for word, what you could not confirm, and where the README facts were wrong.
