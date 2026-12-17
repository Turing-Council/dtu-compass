# DTU Compass launch kit (I-8, WP-K)

Made on 2026-12-12 from production (https://compass.turingcouncil.com) with the `tc-brand` skill.
Every screenshot is the live site, light theme, signed out; every number is real and listed with
its source in `reddit-facts.md`. Nothing here has been printed, posted or sent.

## Files

| File | Format | Size | What it is |
|---|---|---|---|
| `tc-flyer-dtu-compass-grades-en-a4.pdf` | PDF, A4, 1 page, fonts embedded | 96 KB | Flyer, grades, English: 02105 grade chart, three counts, QR (`grades-en`) |
| `tc-flyer-dtu-compass-grades-da-a4.pdf` | PDF, A4, 1 page, fonts embedded | 97 KB | Flyer, grades, Danish: same with the Danish chart (`grades-da`) |
| `tc-flyer-dtu-compass-plan-en-a4.pdf` | PDF, A4, 1 page, fonts embedded | 125 KB | Flyer, planning, English: example plan (autumn 2027, 30 ECTS), QR (`plan-en`) |
| `tc-flyer-dtu-compass-plan-da-a4.pdf` | PDF, A4, 1 page, fonts embedded | 125 KB | Flyer, planning, Danish: same with the Danish planner (`plan-da`) |
| `tc-post-dtu-compass-1-grades-dark-1080x1350.png` | PNG 1080×1350, English | 147 KB | Instagram post 1: 02105 grade distribution, n = 387 |
| `tc-post-dtu-compass-2-explore-dark-1080x1350.png` | PNG 1080×1350, English | 140 KB | Instagram post 2: Explore turning words into filters |
| `tc-post-dtu-compass-3-planner-dark-1080x1350.png` | PNG 1080×1350, English | 114 KB | Instagram post 3: planner example + Compass connector |
| `captions.md` | Markdown | | Caption for each post in English and Danish, and its bio link with UTM tags |
| `reddit-facts.md` | Markdown | | Verified facts and screenshot list for the r/DTU post |
| `screenshots/course-02105-en-light.png` | PNG 2560×1950 | 281 KB | Course page, English |
| `screenshots/course-02105-da-light.png` | PNG 2560×1950 | 279 KB | Course page, Danish |
| `screenshots/course-02105-grades-en-light.png` | PNG 1840×750 | 75 KB | Grade chart only (bars and n), English |
| `screenshots/course-02105-grades-da-light.png` | PNG 1840×750 | 75 KB | Grade chart only, Danish |
| `screenshots/explore-ml-query-en-light.png` | PNG 2380×1086 | 178 KB | Explore with a plain-words query |
| `screenshots/planner-example-en-light.png` | PNG 1540×1390 | 112 KB | Planner example, autumn 2027 (4 courses, 30 ECTS) |

## Links and UTM tags

| Channel | URL |
|---|---|
| Flyers (QR) | `https://compass.turingcouncil.com/?utm_source=flyer&utm_medium=print&utm_campaign=launch&utm_content=<variant>`, with `<variant>` = `grades-en`, `grades-da`, `plan-en`, `plan-da` |
| Instagram | `utm_source=instagram&utm_medium=social&utm_campaign=launch&utm_content=post1-grades` (etc., see `captions.md`) |
| Reddit | `https://compass.turingcouncil.com/?utm_source=reddit&utm_medium=social&utm_campaign=launch` |

All four QR codes were decoded from the finished PDFs (rendered at 300 dpi, decoded with
`zxing-cpp`) and match their URLs exactly.

The Instagram images are English only; the captions in `captions.md` are in English and Danish.

## How it was made

Screenshots: Playwright (Chromium) at 1280×900, device scale 2, `colorScheme: light`, from
`/course/02105`, `/search` (query typed in), `/plan`, and the `/da` versions. The grade-chart
crops come from the course page at a 640 px wide viewport (device scale 3), so the labels are
bigger relative to the chart and stay readable at phone feed size. Layouts: HTML with
Poppins and JetBrains Mono, rendered by Chromium to PDF (flyers) and PNG (posts). Posts start
from the brand-kit background `05-social/background/tc-bg-instagram-portrait-1080x1350.png`;
flyers use `assets/brand/dtu-compass-lockup-light.svg` (vector). The scripts were throwaway and
are not committed; re-shoot when the UI changes.

## Still needs a human

- **Approval (D8).** The TC Head of Marketing & Communications approves the material, and the
  DTU Compass mark itself is still a draft pending their approval (`docs/design/README.md`, #26).
- **Printing.** The flyers have a white background and no bleed, so any office printer works; the
  screenshots are about 260–300 dpi at print size, and no text is set below 9 pt. Print a test page and scan all four QR codes with
  a phone before printing a stack. Putting them up on campus is manual.
- **Posting.** Instagram posts and captions go out from the TC account, by a person. Set the bio
  link per post (`captions.md`).
- **Reddit.** The maintainer writes the r/DTU post from `reddit-facts.md`, after reading the
  sub's self-promotion rules (not checked: reddit blocked the automated request). Re-check the
  numbers on the day.
- **Signed-in MCP edit.** Post 3 and its captions only say Claude or ChatGPT can search courses
  and read your plan. Restore "and edit" (DA: "og rette") once the maintainer has tried one real
  edit from Claude.
- **9:16 video.** Not in this kit; it comes from the separate video step (I-6 / WP-J).
- **Landing page.** Not used: on 2026-12-12 production still showed the old home page (the 3D
  grade terrain, PR #191, was not merged yet). No asset here depends on it.
- **Anti-slop review.** WP-K asks for a separate agent to review the copy against the I-8 rules
  before the maintainer sees it.
