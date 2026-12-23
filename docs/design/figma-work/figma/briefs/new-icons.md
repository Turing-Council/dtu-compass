# Your page: "App icons and share images" (new). Then two small text fixes
Read `docs/design/figma-work/figma/GUIDE.md` first and follow it. All **Launch**. This page shows files, not screens, so use sections "App icons", "Share images", "In use". Plain frames in the exact pixel size of the file are right here; everything inside them comes from the library: Brand mark, Logo, Compass, Course code, text styles, colour names. Look at the boards "Brand" and "Compass" on the page "Components" and at Home 99:5581 first.

## App icons (today's files in `web/app` and `web/public`)
- `icon.svg` and `favicon.ico`: the mark at 16, 32 and 48 px, drawn at true size and once enlarged. It must still read at 16: if the four-colour mark turns to mud there, make a simpler small version (fewer parts, same idea) and say from which size it is used.
- `apple-icon.png` 180 × 180: square, no transparency, no rounded corners (the phone cuts them).
- `icon-192.png`, `icon-512.png`, and `icon-maskable-512.png` 512 × 512: everything important inside a circle of 409 px in the middle. Show that circle as a thin guide beside the file, not in it.
- On light and on dark browser bars.
- Colours for `site.webmanifest` (read the file: `web/public/site.webmanifest`) and for `themeColor` in `web/app/layout.tsx`: give the colour name of our tokens and the hex value, light and dark.
Under each file: name, size, background, what it is used for.

## Share images, 1200 × 630
Read `web/app/(site)/course/[code]/opengraph-image.tsx`: it is made by `ImageResponse`, which knows only flex rows and columns, plain colours, text and simple SVG. No grid, no shadows, no blur. Fonts must be given to it as files (Outfit, Inter). It must be readable at 300 px wide in a chat: few words, big. English only, one card for both languages. Only values the API has; a missing value leaves its block out; an average says how many students it is based on.
1. **The site** (`opengraph-image.png`, a still picture, so the big Compass may be on it): Logo, "Know the course before you sign up." or the words of our Home, one short line.
2. **A course** 02451: code, title, ECTS, when, average 5.3 (5,995 students), pass rate 74%.
3. **Pass or fail** 02476: 94% passed, no average. 4. **A new course** 02820: no numbers yet, still a good card. 5. **The longest title** 12100 or 30760: at most three lines, then "…".
A shared plan has no card of its own: its content is behind the # and never reaches the server. Write this in the note of 1.

## In use
One row of small true-size examples: a browser tab, the icon on a phone's home screen, a course link in a chat (plain, no real app's logo).

## Then, on two other pages (after your page is finished, one script at a time)
- **Foundations** 106:27568: (a) the text about motion 106:46443 and the description of the part Home hero 96:6427 disagree. True: the compass on the home page floats a little at rest and turns to a course; nothing else moves on its own; with "reduce motion" nothing moves. Nothing bounces. Correct the Foundations text only, and tell me what the Home hero description must say. (b) the focus sample 106:46281: the chip must be the real Chip in `State: "Focus"`. (c) add a small table "Order of layers", lowest to highest: page · sticky head and compare bar · tab bar · menus and popovers · scrim · window and sheet · toast · tooltip. Keep it in the style of the tables there.
- **Colour palettes**, text 105:10682: it says 490 combinations, the true number is 510.
